import * as THREE from 'three';

/**
 * Every prop uses one of a handful of materials. All are MeshStandardMaterial patched in onBeforeCompile,
 * so lights, shadows, fog and environment maps keep working whatever the main renderer does.
 *
 * Vertex layout (see tools/blender/prop_common.py):
 *   color  rgb = sqrt(tint / 2), a = how much falling snow can settle here
 *   aData  x = texture layer, y = emission, z = wind weight, w = flags (1 dark core, 2 metal, 4 cloth wave, 8 hanging swing, 16 no snow)
 * Instance layout (interleaved, 8 floats):
 *   iA = x, y, z, scale     iB = yaw, tilt, packed tint, lod fade (2 + strength = see-through, right in front of the camera)
 */
export type MatKey = 'solid' | 'rock' | 'foliage' | 'ice' | 'impostor' | 'water' | 'fur';
export const LAYERS = ['snow', 'rock', 'cliff', 'bark', 'plank', 'siding', 'timber', 'logend', 'stone', 'plaster', 'shingle', 'rust', 'metal', 'cloth', 'rope', 'hay', 'ice', 'glow', 'cedar', 'paint'] as const;

/** Shared by all prop materials: change .value once and every prop follows. */
export const propUniforms = {
  /** 0..1 snow cover on upward faces and boughs. 0.5 is the normal look, 1 after heavy snowfall. */
  uSnow: { value: 0.5 },
  /** 0..1 emission of windows, lanterns and light strings. */
  uNight: { value: 0.35 },
  uTime: { value: 0 },
  /** 1 = edges of needles are smoothed by the samples of the render target, 0 = there are none (low quality). */
  uCover: { value: 0 },
  uWind: { value: 0.5 },
  /** Direction the wind blows to, xz. */
  uWindDir: { value: new THREE.Vector2(0.8, 0.6) },
  /** Colour of lying snow, linear. Match this to the ground material. */
  uSnowTint: { value: new THREE.Color(0.80, 0.86, 0.94) },
};

export interface PropTextures {
  solidD: THREE.DataArrayTexture; solidN: THREE.DataArrayTexture;
  foliageD: THREE.DataTexture; foliageN: THREE.DataTexture;
  impostorD: THREE.DataTexture | null; impostorN: THREE.DataTexture | null;
}

const VERT_PARS = /* glsl */`
attribute vec4 aData;
#ifndef USE_COLOR_ALPHA
attribute vec4 color;
#endif
#ifdef PROP_INST
attribute vec4 iA; attribute vec4 iB;
#endif
#ifndef USE_UV
#endif
uniform float uTime, uWind; uniform vec2 uWindDir;
varying vec2 vPUv; varying vec4 vPC; varying vec3 vPW; varying vec3 vPN;
flat varying vec4 vPD; flat varying vec4 vPI;
#ifdef PROP_IMPOSTOR
uniform vec4 uImpDim[8];
varying vec2 vPUv1; flat varying vec3 vPYaw; varying float vPMix;
#endif
vec3 propRot(vec3 v){
#ifdef PROP_INST
  float ct = cos(iB.y), st = sin(iB.y), cy = cos(iB.x), sy = sin(iB.x);
  v = vec3(v.x, ct * v.y - st * v.z, st * v.y + ct * v.z);
  return vec3(cy * v.x + sy * v.z, v.y, cy * v.z - sy * v.x);
#else
  return v;
#endif
}
vec3 propUnpack(float t){ return vec3(floor(t / 65536.), floor(mod(t, 65536.) / 256.), mod(t, 256.)) / 255.; }
/** below zero it is no colour but the ground a stone lies on, see lieOn() */
vec3 propTint(float t){ return t < 0. ? vec3(1.) : propUnpack(t); }
/** Position in field space with wind. */
vec3 propPos(vec3 p){
#ifdef PROP_INST
  vec3 o = iA.xyz; float s = iA.w;
  float ph = o.x * .37 + o.z * .23;
#else
  vec3 o = vec3(0.); float s = 1.; float ph = modelMatrix[3].x * .37 + modelMatrix[3].z * .23;
#endif
  float w = aData.z / 255.;
#ifdef PROP_TREE
  // whole-tree sway grows with height, boughs flutter with their own weight
  float hgt = max(p.y, 0.) * .1; vec3 q = propRot(p * s);
  float gust = .55 + .45 * sin(uTime * .7 + o.x * .021 + o.z * .017);
  float sway = (sin(uTime * 1.15 + ph) * .55 + .45) * gust * uWind * hgt * hgt * .30;
  float fl = sin(uTime * 3.1 + p.x * 1.7 + p.y * 2.3 + p.z * 1.9 + ph) * w * uWind * .085 * (.6 + gust);
  q.xz += uWindDir * (sway + fl * .6); q.y += fl - sway * hgt * .12;
  return q + o;
#else
  int fg = int(aData.w + .5);
  if (w > 0. && (fg & 4) != 0) {
    float k = uTime * (3. + 4. * uWind) + ph;
    p.z += (sin(p.x * 3.4 - k) * .6 + sin(p.x * 1.7 + p.y * 2.6 - k * .73) * .55) * w * (.12 + .38 * uWind);
    p.y += sin(p.x * 2.6 - k * .9) * w * .06 * uWind;
  } else if (w > 0. && (fg & 8) != 0) {
    float k = uTime * 1.9 + ph + p.x * .9;
    p.z += (sin(k) + .4 * sin(k * 2.3 + 1.)) * w * (.05 + .30 * uWind); p.x += sin(k * .8 + 2.) * w * .06 * uWind;
  }
  return propRot(p * s) + o;
#endif
}
`;

const FRAG_PARS = /* glsl */`
varying vec2 vPUv; varying vec4 vPC; varying vec3 vPW; varying vec3 vPN;
flat varying vec4 vPD; flat varying vec4 vPI;
uniform float uSnow, uNight, uCover; uniform vec3 uSnowTint; uniform float uTime;
float pSnow = 0.; float pAo = 1.;
float pNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1., 0.), vec2(127.1, 311.7)), dot(i + vec2(0., 1.), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
float pSoft(vec2 p){ return pNoise(p * 5.) * .7 + pNoise(p * 12.) * .3; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
/** Cross-fade without holes: the arriving LOD (f < 0) fades in while the leaving one (f >= 0) is still whole, then that one fades out. */
float propPart(float f){ if (f > 1.5) return floor((f - 2.) * 4. + .5) * .25;   // even steps the samples can show, no net of dots
   return f >= 1. ? 1. : clamp(2. * (f >= 0. ? f : 1. + f), 0., 1.); }
void propFade(float f){ if (f > 1.5) { if (uCover < .5 ? ign(gl_FragCoord.xy) >= f - 2. : propPart(f) < .1) discard; } else if (f < 1. && ign(gl_FragCoord.xy) >= propPart(f)) discard; }
/** Sharp cut-out edge as pixel coverage. */
float propCut(float a, float f){ if (uCover < .5) { propFade(f); if (a < .5) discard; return 1.; } a = clamp((a - .5) / max(fwidth(a), .0001) + .5, 0., 1.) * propPart(f); if (a < .03) discard; return a; }
mat3 propTBN(vec3 eye, vec3 N, vec2 uv){
  vec3 q0 = dFdx(eye), q1 = dFdy(eye); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 a = cross(q1, N), b = cross(N, q0);
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max(dot(T, T), dot(B, B)); return mat3(T, B, N) * mat3(vec3(d == 0. ? 0. : inversesqrt(d), 0., 0.), vec3(0., d == 0. ? 0. : inversesqrt(d), 0.), vec3(0., 0., 1.));
}
float h13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
`;

const SNOW_LIGHT = /* glsl */`
#include <lights_fragment_maps>
{ // Snow scatters light: shade is filled with blue instead of going grey.
  irradiance *= mix(vec3(1.), vec3(1.02, 1.10, 1.24), pSnow);
}`;

/** Fragment pieces per material family. */
const SOLID_MAP = /* glsl */`
propFade(vPI.w); diffuseColor.a = vPI.w > 1.5 && uCover > .5 ? propPart(vPI.w) : 1.;
vec3 pTint = vPC.rgb * vPC.rgb * 2.;
vec3 pUv = vec3(vPUv, vPD.x);
vec4 pA = texture(uSolidD, pUv), pM = texture(uSolidN, pUv);
vec3 pWN = normalize(vPN);
int pFlags = int(vPD.w + .5);
bool pIsSnow = vPD.x < .5;
pSnow = pIsSnow ? 1. : 0.;
if (!pIsSnow) {
  float amt = pWN.y + (uSnow - .5) * .9 + (.5 - pA.a) * .30 + (texture(uSolidD, vec3(vPW.xz * .31 + vPW.y * .17, 0.)).a - .5) * .5;
  pSnow = smoothstep(.70, .88, amt) * smoothstep(.35, .75, vPC.a);
}
pAo = 1.;
vec3 pBase = pA.rgb * pTint * vPI.rgb;
if ((pFlags & 32) != 0) {   // worn paint: grime low down and in patches, faded and scratched above, snow dust clinging to it
  float g1 = texture(uSolidD, vec3(vPUv * .43 + .3, 2.)).a, g2 = texture(uSolidD, vec3(vPUv * 1.7, 2.)).a, low = 1. - smoothstep(.55, 1.9, vPD.z * .02);
  float grime = smoothstep(.42, .78, g1 * .7 + low * .55) * .75; pBase = mix(pBase * mix(.82, 1.12, g2), vec3(.105, .092, .080), grime);
  pSnow = max(pSnow, smoothstep(.60, .86, g2 * .55 + low * .62) * .72);
}
diffuseColor.rgb = pIsSnow ? uSnowTint * (pA.rgb / .80) * mix(pTint, sqrt(max(pTint, 0.)), .35) : mix(pBase, uSnowTint * mix(vec3(1.), pTint, .3), pSnow);
if ((pFlags & 64) != 0) {   // a heap of blown snow: it thins out in a ragged edge and has no border
  float rim = smoothstep(.0, 1., vPC.a * 1.5 - .5 + (pA.a - .5) * .5 + (pNoise(vPW.xz * 3.1) - .5) * .55); if (uCover < .5 ? ign(gl_FragCoord.xy) >= rim : rim < .06) discard; if (uCover > .5) diffuseColor.a = rim;
}
`;
const SOLID_NORMAL = /* glsl */`
{
  vec3 mN = vec3(pM.xy * 2. - 1., 0.); mN.z = sqrt(max(0., 1. - dot(mN.xy, mN.xy)));
  mN.xy *= vec2(1., -1.) * (pIsSnow ? .75 : mix(1.15, .15, pSnow));
  normal = normalize(propTBN(-vViewPosition, normal, vPUv) * mN);
}`;
/** Snow the wind has piled up at the foot of a stone: higher on the lee side, with a ragged edge. */
const DRIFT = /* glsl */`
float propDrift(float n, float r){ if (vPH > 4.) return 0.; float lee = dot(normalize(vPN.xz + 1e-4), vec2(.80, .60)); float top = .20 + .22 * lee + (n - .5) * .55 + (texture(uSolidD, vec3(vPW.xz * .11, 0.)).a - .5) * .5; return 1. - smoothstep(top, top + .16 + .10 * r, vPH); }
`;
const ROCK_MAP = /* glsl */`
propFade(vPI.w);
vec3 pTint = vPC.rgb * vPC.rgb * 2.;
vec3 pWN = normalize(vPN); bool pIsSnow = false;
pSnow = vPD.x < .5 ? 1. : 0.;
// Biplanar in object metres: no UV seams and constant texel density on every rock and cliff.
vec3 rP = vPObj * ROCK_FREQ; vec2 rW = abs(vPObjN.xz) + 1e-3; rW = rW * rW * rW; rW /= rW.x + rW.y;
vec2 uvX = vec2(rP.z, -rP.y + rP.x * .15), uvZ = vec2(rP.x, -rP.y + rP.z * .15);
vec2 dxX = dFdx(uvX), dyX = dFdy(uvX), dxZ = dFdx(uvZ), dyZ = dFdy(uvZ);
vec4 aX = textureGrad(uSolidD, vec3(uvX, vPD.x < .5 ? 2. : vPD.x), dxX, dyX), aZ = textureGrad(uSolidD, vec3(uvZ, vPD.x < .5 ? 2. : vPD.x), dxZ, dyZ);
vec4 mX = textureGrad(uSolidN, vec3(uvX, vPD.x < .5 ? 2. : vPD.x), dxX, dyX), mZ = textureGrad(uSolidN, vec3(uvZ, vPD.x < .5 ? 2. : vPD.x), dxZ, dyZ);
rW = clamp((rW + (vec2(aX.a, aZ.a) - .5) * .5 - .25) * 2., 0.001, 1.); rW /= rW.x + rW.y;
vec4 pA = aX * rW.x + aZ * rW.y, pM = mX * rW.x + mZ * rW.y;
vec4 rMac = texture(uSolidD, vec3((rP.xy + rP.zy * vec2(.7, .3)) * .19, 1.));
pA.rgb *= mix(.62, 1.5, smoothstep(.10, .34, dot(rMac.rgb, vec3(.33)))) * vec3(1., 1., 1.02);
vec4 sT = texture(uSolidD, vec3(vPW.xz * .42, 0.)), sM = texture(uSolidN, vec3(vPW.xz * .42, 0.));
{
  float amt = pWN.y + (uSnow - .5) * .8 + (.5 - pA.a) * .42 + (sT.a - .5) * .5;
  pSnow = max(pSnow, smoothstep(.50, .64, amt) * smoothstep(.2, .6, vPC.a));
  pSnow = max(pSnow, propDrift(sT.a, pA.a));
}
vec3 pBase = pA.rgb * pTint * vPI.rgb * mix(.62, 1., smoothstep(.0, .9, vPH));   // damp and dark where it comes out of the snow
vec2 sR = (sM.xy * 2. - 1.) * .9 + (texture(uSolidN, vec3(vPW.xz * .13 + .3, 0.)).xy * 2. - 1.) * 1.1; float pRelief = clamp(.96 + dot(sR, vec2(.62, .38)) * .55, .72, 1.12) * mix(.80, 1., smoothstep(.15, .85, pWN.y));
diffuseColor.rgb = mix(pBase, uSnowTint * (sT.rgb / .80) * pRelief * mix(vec3(1.), pTint, .45), pSnow);
`;
const ROCK_NORMAL = /* glsl */`
{
  vec2 nX = (mX.xy * 2. - 1.) * vec2(1., -1.), nZ = (mZ.xy * 2. - 1.) * vec2(1., -1.); vec2 nS = (sM.xy * 2. - 1.) * .8 + (texture(uSolidN, vec3(vPW.xz * .13 + .3, 0.)).xy * 2. - 1.) * .9;
  vec3 g = vPObjN; vec3 oN = vec3(nZ.x * rW.y * 1.25, -(nX.y * rW.x + nZ.y * rW.y) * 1.25, nX.x * rW.x * 1.25) * vec3(1., 1., 1.);
  vec3 dW = mix(oN, vec3(nS.x, 0., nS.y), pSnow);
  normal = normalize(normal + (viewMatrix * vec4(propFragRot(dW), 0.)).xyz);
}`;
const FOLIAGE_MAP = /* glsl */`
vec4 pA = texture2D(uFoliageD, vPUv); vec4 pM = texture2D(uFoliageN, vPUv);
{ // mip levels thin out needles: give the lost coverage back, then sharpen
  vec2 dx = dFdx(vPUv * vec2(2048., 1024.)), dy = dFdy(vPUv * vec2(2048., 1024.)); float lod = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy))));
  pA.a *= 1. + lod * .22;
}
bool pCore = mod(vPD.w, 2.) > .5, pPad = vPD.w > 3.5; bool pBare = vPD.w > 1.5;   // close up the snow is made of real pillows, the needles only carry a dusting
// the rim of a pillow crumbles between the needles instead of ending in a clean line
float pRim = 1., pLump = .5; if (pPad) { pLump = pNoise(vPUv * 7.) * .5 + pNoise(vPUv * 17.) * .32 + pNoise(vPUv * 41.) * .18; pRim = clamp((vPC.a - .03 - (1. - pLump) * .40) * 4. + .5, 0., 1.); }
float pCov = propCut(pCore ? 1. : pPad ? pRim : pA.a, vPI.w);
vec3 pTint = vPC.rgb * vPC.rgb * 2.; float pFace = gl_FrontFacing ? 1. : 0.;
if (pBare && !pPad && !pCore) { // no needles were painted where the texture has its snow: take them from the hanging twigs
  float k = smoothstep(.36, .5, pM.b); if (k > 0.) { vec2 t = fract(vPUv * vec2(4., 2.)), q = abs(fract(vec2(t.x * 1.3 + t.y * .5, t.y * 1.1 - abs(t.x - .5) * .9) * 1.0 + .13) * 2. - 1.); vec2 a = vec2(3., 0.) + vec2(.14 + .72 * q.x, .22 + .52 * q.y);
    vec2 gx = dFdx(vPUv) * 1.7, gy = dFdy(vPUv) * 1.7; vec4 d = textureGrad(uFoliageD, a / vec2(4., 2.), gx, gy), n = textureGrad(uFoliageN, a / vec2(4., 2.), gx, gy); pA.rgb = mix(pA.rgb, d.rgb * mix(.45, 1.25, d.a), k); pM.xy = mix(pM.xy, n.xy, k); } }
pSnow = pPad ? 1. : pCore ? 0. : pFace * smoothstep(.40, .56, pM.b + (uSnow - .5) * .45) * (pBare ? .10 : 1.);
vec4 sT = vec4(.8); vec3 sM = vec3(.5); if (pPad) { vec3 sw = abs(normalize(vPN)); vec2 su = sw.y > .55 ? vPW.xz : sw.x > sw.z ? vPW.zy : vPW.xy; sT = texture(uSolidD, vec3(su * .6, 0.)); sM = texture(uSolidN, vec3(su * .6, 0.)).xyz; }
float pVar = fract(sin(dot(vPI.rgb, vec3(1.)) + vPW.y * 0.) * 43758.5);
vec3 pNeedle = pA.rgb * vec3(1.55, 1.75, 1.75) * vPI.rgb * pTint * (pFace > .5 ? 1. : .8);
diffuseColor.rgb = mix(pNeedle, uSnowTint * (sT.rgb / .80) * mix(vec3(1.), pTint, pPad ? .9 : .55), pSnow); if (pPad) diffuseColor.rgb *= mix(vec3(.66, .74, .86), vec3(1.), smoothstep(.0, .30, vPC.a - (1. - pLump) * .22)); diffuseColor.a = pCov;
`;
const FOLIAGE_NORMAL = /* glsl */`
{
  normal = normalize(vNormal); if (pPad) { vec2 q = (sM.xy * 2. - 1.) * .35; normal = normalize(normal + (viewMatrix * vec4(q.x, 0., q.y, 0.)).xyz);
    vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), rx = cross(dy, normal), ry = cross(normal, dx); float det = dot(dx, rx); vec2 dh = (vec2(pSoft(vPUv + dFdx(vPUv)), pSoft(vPUv + dFdy(vPUv))) - pSoft(vPUv)) * .10; normal = normalize(abs(det) * normal - sign(det) * (dh.x * rx + dh.y * ry)); } else {
  vec3 mN = vec3(pM.xy * 2. - 1., 0.); mN.z = sqrt(max(.05, 1. - dot(mN.xy, mN.xy))); mN.xy *= vec2(1., -1.) * mix(.8, 1.05, pSnow);
  normal = normalize(propTBN(-vViewPosition, normal, vPUv) * mN); }
}`;
const IMPOSTOR_MAP = /* glsl */`
vec2 iDx = dFdx(vPUv), iDy = dFdy(vPUv); vec2 iUv = ign(gl_FragCoord.yx + 17.) < vPMix ? vPUv1 : vPUv;
{ // stay inside this tree's own row of pictures: from far away the foot of the row above showed as a thin line over the top
  float rows = uImpDim[0].w, m = clamp(max(abs(iDx.y), abs(iDy.y)) * rows, .004, .2); iUv.y = (vPYaw.z + clamp(iUv.y * rows - vPYaw.z, m, 1. - m)) / rows; }
vec4 pA = textureGrad(uImpD, iUv, iDx, iDy), pM = textureGrad(uImpN, iUv, iDx, iDy);
{ vec2 dx = iDx * uImpSize, dy = iDy * uImpSize; float lod = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))); pA.a *= 1. + lod * .18; }
float pCov = propCut(pA.a, vPI.w);
pSnow = pM.a; vec3 iN = normalize(pM.xyz * 2. - 1.);
pSnow = clamp(pSnow + (uSnow - .5) * .9 * smoothstep(.1, .7, iN.y), 0., 1.);
diffuseColor.rgb = mix(pA.rgb * mix(vPI.rgb, vec3(1.), pM.a), uSnowTint * .92, max(0., pSnow - pM.a)); diffuseColor.a = pCov;
`;
const IMPOSTOR_NORMAL = /* glsl */`
{ vec3 w = vec3(vPYaw.y * iN.x + vPYaw.x * iN.z, iN.y, vPYaw.y * iN.z - vPYaw.x * iN.x); normal = normalize((viewMatrix * vec4(w, 0.)).xyz); }`;
const ICE_MAP = /* glsl */`
propFade(vPI.w);
vec3 pTint = vPC.rgb * vPC.rgb * 2.; vec3 pWN = normalize(vPN);
vec3 iV = normalize(cameraPosition - vPW);
vec3 iq = vPObj * .42; vec3 iw = pow(abs(vPObjN), vec3(3.)); iw /= iw.x + iw.y + iw.z;
// Parallax: the crack layer is sampled again deeper along the refracted ray, which reads as volume.
vec3 iR = refract(-iV, pWN, .76) * .22;
vec4 c0 = texture(uSolidD, vec3(iq.zy, 16.)) * iw.x + texture(uSolidD, vec3(iq.xz, 16.)) * iw.y + texture(uSolidD, vec3(iq.xy, 16.)) * iw.z;
vec3 ip = iq * .6 + iR; float c1 = dot((texture(uSolidD, vec3(ip.zy + .37, 16.)) * iw.x + texture(uSolidD, vec3(ip.xz + .37, 16.)) * iw.y + texture(uSolidD, vec3(ip.xy + .37, 16.)) * iw.z).rgb, vec3(.33));
float iF = pow(1. - clamp(dot(pWN, iV), 0., 1.), 2.5); float iD = vPD.y / 255.;
vec3 deep = vec3(.018, .17, .34), mid = vec3(.10, .45, .66), rim = vec3(.62, .84, .95);
vec3 iC = mix(deep, mid, smoothstep(.05, .55, c1)); iC = mix(iC, rim, clamp(iF * .8 + smoothstep(.35, .8, dot(c0.rgb, vec3(.33))) * .55, 0., 1.));
vec4 sT = texture(uSolidD, vec3(vPW.xz * .42, 0.)), sM = texture(uSolidN, vec3(vPW.xz * .42, 0.)), sB = texture(uSolidN, vec3(vPW.xz * .13 + .3, 0.));
float amt = pWN.y + (uSnow - .5) * .7 + (sT.a - .5) * .5;
pSnow = vPD.x < .5 ? 1. : max(smoothstep(.62, .80, amt) * smoothstep(.35, .75, vPC.a), propDrift(sT.a, c0.a));
vec2 sR = (sM.xy * 2. - 1.) * .9 + (sB.xy * 2. - 1.) * 1.1; float pRelief = clamp(.96 + dot(sR, vec2(.62, .38)) * .55, .72, 1.12) * mix(.80, 1., smoothstep(.15, .85, pWN.y));
vec3 iGlow = (iC * iC * 1.2 + deep * .35) * (1. - pSnow);
diffuseColor.rgb = mix(iC * pTint * vPI.rgb, uSnowTint * (sT.rgb / .80) * pRelief * mix(vec3(1.), pTint, .45), pSnow);
`;
const ICE_NORMAL = /* glsl */`
{ vec3 n0 = texture(uSolidN, vec3(iq.xy * 1.7 + iq.zy * .6, 1.)).xyz * 2. - 1.; normal = normalize(normal + (viewMatrix * vec4(n0.x, n0.y, -n0.x, 0.)).xyz * .22 * (1. - pSnow));
  vec2 nS = sR * pSnow; normal = normalize(normal + (viewMatrix * vec4(nS.x, 0., nS.y, 0.)).xyz); }`;

const WATER_MAP = /* glsl */`
propFade(vPI.w);
vec3 pTint = vPC.rgb * vPC.rgb * 2.; vec2 wp = vPW.xz;
// Two drifting layers of the snow normal map make lazy ripples; milky mineral water stays bright.
vec2 w0 = texture(uSolidN, vec3(wp * .23 + vec2(uTime * .021, uTime * .013), 0.)).xy - .5, w1 = texture(uSolidN, vec3(wp * .41 - vec2(uTime * .017, uTime * .026), 0.)).xy - .5;
float wr = length(w0 + w1); vec3 wC = mix(vec3(.10, .46, .50), vec3(.36, .74, .74), smoothstep(.0, .22, wr) * .5 + .25) * pTint;
diffuseColor.rgb = wC;
`;
const WATER_NORMAL = /* glsl */`{ vec2 r = (w0 + w1) * .55; normal = normalize(normal + (viewMatrix * vec4(r.x, 0., r.y, 0.)).xyz); }`;

/** lit: the geometry carries baked lamp light in the attribute aLit (rgb) */
export interface PatchOpts { key: MatKey; inst: boolean; bake?: 0 | 1 | 2 | 3; lit?: boolean }

const cache = new Map<string, THREE.Material>();
let tex: PropTextures | null = null;
export const impostorDims: THREE.Vector4[] = Array.from({ length: 8 }, () => new THREE.Vector4(1, 1, 0, 0));
export function setPropTextures(t: PropTextures): void { tex = t; for (const m of cache.values()) m.dispose(); cache.clear(); }

function uniformsFor(): Record<string, THREE.IUniform> {
  const t = tex!;
  return {
    ...propUniforms, uSolidD: { value: t.solidD }, uSolidN: { value: t.solidN }, uFoliageD: { value: t.foliageD }, uFoliageN: { value: t.foliageN },
    uImpD: { value: t.impostorD }, uImpN: { value: t.impostorN }, uImpDim: { value: impostorDims }, uImpSize: { value: new THREE.Vector2(t.impostorD?.image.width ?? 1, t.impostorD?.image.height ?? 1) },
  };
}

function patchVertex(src: string, o: PatchOpts, depth: boolean): string {
  const imp = o.key === 'impostor';
  const pos = imp ? /* glsl */`
    vec4 dim = uImpDim[int(iB.y + .5)];
    vec3 toC = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz - iA.xyz; float az = atan(toC.x, toC.z); vec3 rt = vec3(cos(az), 0., -sin(az));
    float k = mod((az - iB.x) / 6.2831853 * 8. + 16., 8.); float k0 = floor(k); vPMix = smoothstep(.2, .8, k - k0);
    vPYaw = vec3(sin(iB.x), cos(iB.x), dim.z);
    vec2 q = vec2(position.x + .5, 1. - position.y); vPUv = (vec2(k0, dim.z) + q) / vec2(8., dim.w); vPUv1 = (vec2(mod(k0 + 1., 8.), dim.z) + q) / vec2(8., dim.w);
    float hh = max(position.y, 0.) * dim.y * .1; float sw = (sin(uTime * 1.15 + iA.x * .37 + iA.z * .23) * .55 + .45) * uWind * hh * hh * .3;
    vec3 transformed = iA.xyz + (rt * position.x * dim.x + vec3(0., (position.y - .02) * dim.y, 0.)) * iA.w; transformed.xz += uWindDir * sw;
    vPC = vec4(1.); vPD = vec4(0.); vPI = vec4(propTint(iB.z), iB.w); vPW = (modelMatrix * vec4(transformed, 1.)).xyz; vPN = vec3(0., 1., 0.);`
    : /* glsl */`
    vec3 transformed = propPos(position);
    vPUv = uv; vPC = color; vPD = aData; vPW = (modelMatrix * vec4(transformed, 1.)).xyz;
    #ifdef PROP_INST
      vPI = vec4(propTint(iB.z), iB.w);
    #else
      vPI = vec4(1.);
    #endif
    #if defined(PROP_OBJ)
      #ifdef PROP_INST
        vPObj = position * iA.w; vPYw = vec2(sin(iB.x), cos(iB.x));
        vPH = 9.; if (iB.z < 0.) { vec3 g = propUnpack(-iB.z), w = propRot(position * iA.w); vPH = w.y - g.y * 2.55 - dot(w.xz, g.xz * 3. - 1.5); }
      #else
        vPObj = position; vPYw = vec2(0., 1.); vPH = 9.;
      #endif
      vPObjN = normal;
    #endif`;
  let s = src.replace('#include <common>', `#include <common>\n${VERT_PARS}${o.key === 'rock' || o.key === 'ice' ? '\n#define PROP_OBJ\nvarying float vPH; varying vec3 vPObj; varying vec3 vPObjN; flat varying vec2 vPYw;' : ''}`);
  s = s.replace('#include <begin_vertex>', pos + (o.key === 'fur' ? '' : ''));
  if (!depth) s = s.replace('#include <beginnormal_vertex>', imp ? 'vec3 objectNormal = vec3(0., 1., 0.);' : 'vec3 objectNormal = propRot(normal); vPN = normalize(mat3(modelMatrix) * objectNormal);');
  return s;
}

const FRAG: Partial<Record<MatKey, { pars: string; map: string; normal: string; rough: string; metal?: string; emissive?: string }>> = {
  solid: {
    pars: 'uniform sampler2DArray uSolidD, uSolidN;', map: SOLID_MAP, normal: SOLID_NORMAL,
    rough: 'float roughnessFactor = mix(pM.z, .82, pSnow);', metal: 'float metalnessFactor = (pFlags & 2) != 0 ? .8 * (1. - pSnow) : 0.;',
    emissive: 'if (vPD.y > 0.) { float e = vPD.y / 255.; totalEmissiveRadiance += pA.rgb * pTint * vPI.rgb * e * mix(.25, 5., uNight); }',
  },
  rock: {
    pars: `uniform sampler2DArray uSolidD, uSolidN; varying float vPH; varying vec3 vPObj; varying vec3 vPObjN; flat varying vec2 vPYw;\n#define ROCK_FREQ .23\nvec3 propFragRot(vec3 v){ return vec3(vPYw.y * v.x + vPYw.x * v.z, v.y, vPYw.y * v.z - vPYw.x * v.x); }${DRIFT}`,
    map: ROCK_MAP, normal: ROCK_NORMAL, rough: 'float roughnessFactor = mix(clamp(pM.z, .55, 1.), .82, pSnow);',
  },
  foliage: { pars: 'uniform sampler2D uFoliageD, uFoliageN; uniform sampler2DArray uSolidD, uSolidN;', map: FOLIAGE_MAP, normal: FOLIAGE_NORMAL, rough: 'float roughnessFactor = mix(.78, .84, pSnow);' },
  water: { pars: 'uniform sampler2DArray uSolidD, uSolidN;', map: WATER_MAP, normal: WATER_NORMAL, rough: 'float roughnessFactor = .06;', emissive: 'totalEmissiveRadiance += wC * mix(.04, .35, uNight);' },
  impostor: { pars: 'uniform vec4 uImpDim[8]; uniform sampler2D uImpD, uImpN; uniform vec2 uImpSize; varying vec2 vPUv1; flat varying vec3 vPYaw; varying float vPMix;', map: IMPOSTOR_MAP, normal: IMPOSTOR_NORMAL, rough: 'float roughnessFactor = .85;' },
  ice: {
    pars: 'uniform sampler2DArray uSolidD, uSolidN; varying float vPH; varying vec3 vPObj; varying vec3 vPObjN; flat varying vec2 vPYw;' + DRIFT, map: ICE_MAP, normal: ICE_NORMAL, rough: 'float roughnessFactor = mix(.10 + .25 * c0.a, .82, pSnow);',
    emissive: 'totalEmissiveRadiance += iGlow * vPI.rgb * (.16 + iD * mix(1.6, 5., uNight));',
  },
};

/** Colour material for a family. bake: 1 = output albedo, 2 = output object-space normal + snow (used once to make the impostors). */
export function propMaterial(o: PatchOpts): THREE.MeshStandardMaterial {
  const id = `${o.key}|${o.inst ? 1 : 0}|${o.bake ?? 0}${o.lit ? '|lit' : ''}`; const hit = cache.get(id); if (hit) return hit as THREE.MeshStandardMaterial;
  const f = FRAG[o.key] ?? FRAG.solid!;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, side: o.key === 'foliage' || o.key === 'impostor' ? THREE.DoubleSide : THREE.FrontSide });
  m.name = `prop_${id}`; m.envMapIntensity = 1;
  if ((o.key === 'foliage' || o.key === 'impostor' || o.key === 'solid') && !o.bake) {
    // needles: smooth edges through the samples. The alpha channel also marks mirrors (see Pipeline), so it always ends up at 1 here
    m.alphaToCoverage = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  }
  const defs: Record<string, string> = {}; if (o.inst) defs.PROP_INST = ''; if (o.key === 'foliage') defs.PROP_TREE = ''; if (o.key === 'impostor') defs.PROP_IMPOSTOR = '';
  m.defines = { ...(m.defines ?? {}), ...defs };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniformsFor()); sh.vertexShader = patchVertex(sh.vertexShader, o, false);
    let s = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}\n${f.pars}`);
    s = s.replace('#include <map_fragment>', f.map).replace('#include <normal_fragment_maps>', f.normal).replace('#include <roughnessmap_fragment>', f.rough).replace('#include <lights_fragment_maps>', SNOW_LIGHT);
    if (f.metal) s = s.replace('#include <metalnessmap_fragment>', f.metal);
    if (f.emissive) s = s.replace('#include <emissivemap_fragment>', f.emissive);
    if (o.lit) { sh.vertexShader = sh.vertexShader.replace('#include <common>', 'attribute vec3 aLit; varying vec3 vLit;\n#include <common>').replace('#include <uv_vertex>', '#include <uv_vertex>\nvLit = aLit;'); s = s.replace('#include <common>', 'varying vec3 vLit;\n#include <common>').replace('#include <lights_physical_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLit;\n#include <lights_physical_fragment>'); }
    if (o.key === 'foliage' || o.key === 'impostor') s = s.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColorBlended *= .35; material.specularColor *= .35; material.specularF90 = .35;');
    if (o.key === 'water' && !o.bake) s = s.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = .55;');   // mirrors the scene, see Pipeline
    if (o.bake === 1) s = s.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(diffuseColor.rgb, 1.);').replace('#include <tonemapping_fragment>', '').replace('#include <fog_fragment>', '');
    if (o.bake === 2) s = s.replace('#include <opaque_fragment>', 'gl_FragColor = vec4((vec4(normal, 0.) * viewMatrix).xyz * .5 + .5, 1.);').replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '');
    if (o.bake === 3) s = s.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(vec3(pSnow), 1.);').replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '');
    sh.fragmentShader = s;
  };
  m.customProgramCacheKey = () => `prop|${id}`; cache.set(id, m); return m;
}

/** Shadow material: same vertex motion, alpha test for foliage. */
export function propDepthMaterial(key: MatKey, inst: boolean): THREE.MeshDepthMaterial {
  const id = `d|${key === 'foliage' ? 'foliage' : 'solid'}|${inst ? 1 : 0}`; const hit = cache.get(id); if (hit) return hit as THREE.MeshDepthMaterial;
  const fol = key === 'foliage'; const o: PatchOpts = { key: fol ? 'foliage' : 'solid', inst };
  const m = new THREE.MeshDepthMaterial(); m.name = `prop_${id}`; const defs: Record<string, string> = {}; if (inst) defs.PROP_INST = ''; if (fol) defs.PROP_TREE = ''; m.defines = defs;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniformsFor()); sh.vertexShader = patchVertex(sh.vertexShader, o, true).replace('vPN;', 'vPN;');
    if (fol) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPUv; flat varying vec4 vPD; uniform sampler2D uFoliageD;').replace('#include <map_fragment>', 'if (mod(vPD.w, 2.) < .5 && texture2D(uFoliageD, vPUv).a < .42) discard;');
  };
  m.customProgramCacheKey = () => `prop|${id}`; cache.set(id, m); return m;
}

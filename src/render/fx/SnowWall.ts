// The body of the avalanche: a rolling wall of snow. One piece lies across the valley behind the player, two arms run down both
// sides of the valley past the player; the pieces push into each other, so there is no corner. Billows are pushed out of the surface by moving noise. Particles only dress its rim.
// Drawn twice: a solid core first, then only the powdery outline, blended. That keeps every billow in front of the one behind it.
// Its skin is made of clouds: pictures of real volumes of powder that well up at the foot, roll over the crest and sink in again behind.
// They are sorted from back to front and blended with soft edges, so they melt into one body instead of looking like cut-outs.
import * as THREE from 'three';
import { LAYER, type FxAssets } from './assets';
import { FOG_APPLY, LANE_FRAG, LANE_VERT, fogUniforms, lightUniforms, type FxLight } from './common';
import { smoothstep } from '../../sim/math';

/** Places along one piece, and in all: left arm, front, right arm. */
export const WALL_PART = 11, WALL_N = WALL_PART * 3;
const NOISE = /* glsl */`
float h31(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
// round heads of cloud: distance to the nearest of some wandering centres, so every billow is a dome with a crease around it
vec3 h33(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
const mat3 TURN = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);   // so that the cells never line up with the wall
float dome(vec3 p) { p = TURN * p; vec3 i = floor(p), f = fract(p); float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), r = g + 0.05 + 0.9 * h33(i + g) - f; float e = dot(r, r); float h = clamp(0.5 + 0.5 * (d - e) / 0.10, 0.0, 1.0); d = mix(d, e, h) - 0.10 * h * (1.0 - h); }
  return clamp(1.0 - d, 0.0, 1.0); }`;
const GUIDE = /* glsl */`
uniform vec4 uP[${WALL_N}]; uniform vec4 uD[${WALL_N}]; uniform float uRoll;   // place + height, inward direction + metres along the line
// smooth curve through the guide places of one piece
void guide(float part, float u, out vec4 p, out vec4 d) {
  float f = clamp(u, 0.0, 1.0) * ${(WALL_PART - 1).toFixed(1)}, i = min(floor(f), ${(WALL_PART - 2).toFixed(1)}); f -= i; int k1 = int(part + 0.5) * ${WALL_PART}, k = k1 + int(i);
  int k0 = max(k - 1, k1), k3 = min(k + 2, k1 + ${WALL_PART - 1}); float f2 = f * f, f3 = f2 * f; vec4 w = vec4(-f + 2.0 * f2 - f3, 2.0 - 5.0 * f2 + 3.0 * f3, f + 4.0 * f2 - 3.0 * f3, f3 - f2) * 0.5;
  p = uP[k0] * w.x + uP[k] * w.y + uP[k + 1] * w.z + uP[k3] * w.w; d = uD[k0] * w.x + uD[k] * w.y + uD[k + 1] * w.z + uD[k3] * w.w;
}`;
// powder between the camera and the driver opens a little around them, so the sled can always be made out
const WINDOW = LANE_VERT + 'varying vec3 vH;\nvoid window(vec4 mv, float size) { lane(mv); vec3 hv = (viewMatrix * vec4(uHero, 1.0)).xyz; vH = vec3((mv.xy * (hv.z / min(mv.z, -0.1)) - hv.xy - vec2(0.0, 0.25)) / vec2(1.7, 1.7), hv.z < -1.0 ? smoothstep(-0.6 - 0.4 * size, 0.3, mv.z - hv.z) : 0.0); }\n';
const SEEN = 'clearing() * (1.0 - vH.z * 0.90 * (1.0 - smoothstep(0.0, 1.9, length(vH.xy))))';
const VERT = /* glsl */`
precision highp float;
uniform vec2 uG[${WALL_N}]; varying float vFoot; varying vec3 vS;   // height above the ground · the true lie of the surface, for its outline
${GUIDE}
${WINDOW}varying vec3 vP; varying vec3 vN; varying vec3 vL; varying vec3 vQ;   // vL = place in the rolling snow itself; vQ = billow, height 0..1, end of the arms
#include <fog_pars_vertex>
${NOISE}
vec3 shape(float part, float u, float a, out float lump, out vec3 up, out vec3 loc) {
  vec4 p, d; guide(part, u, p, d); vec2 dir = normalize(d.xz + 1e-5); float H = p.w * (part > 0.5 && part < 1.5 ? 1.0 : mix(0.22, 1.0, smoothstep(1.0, 0.66, u))), th = a * 3.1416;
  // a breaking wave: steep and slightly overhanging towards the racers, long and flat behind
  float c = cos(th), s = sin(th); float in_ = (c > 0.0 ? c * 0.34 : c * 1.15) + 0.36 * s * s;
  vec3 n = normalize(vec3(dir.x * (c + 0.25 * s), s * 0.9 + 0.12, dir.y * (c + 0.25 * s))); up = n;
  // coordinates that travel with the snow, in metres: the face rolls over forwards and down
  loc = vec3(d.w, s * H + uRoll * 3.4, in_ * H + uRoll * 0.9);
  // heads of cloud on heads of cloud: big, middle and small ones, each riding on the one below
  float A = clamp(H / 16.0, 0.0, 1.0); vec3 q = loc / mix(4.5, 8.5, A);
  float b0 = dome(q), b1 = dome((TURN * q) * 2.4 + 3.1); lump = b0 * 0.84 + b1 * 0.16;
  lump = lump * lump * (3.0 - 2.0 * lump) * 0.5 + lump * 0.5;
  float big = 0.80 + 0.42 * n3(vec3(d.w * 0.05, uRoll * 0.22, 4.0));
  return p.xyz + (vec3(dir.x * in_, s, dir.y * in_) * big + n * ((lump - 0.5) * 0.20 - 0.24)) * H - vec3(0.0, 0.5 + 0.06 * H, 0.0);
}
void main() {
  vec3 up, t, l3, o; float l, l1; vec3 p = shape(position.z, position.x, position.y, l, up, l3), pu = shape(position.z, position.x + 0.006, position.y, l1, t, o), pa = shape(position.z, position.x, position.y + 0.008, l1, t, o);
  vec3 n = cross(pa - p, pu - p); n = dot(n, n) > 1e-12 ? normalize(n) : up; if (dot(n, up) < 0.0) n = -n;
  vP = p; vS = n; vN = normalize(mix(n, up, 0.55)); vL = l3; vQ = vec3(l, sin(position.y * 3.1416), position.z > 0.5 && position.z < 1.5 ? 1.0 : smoothstep(0.84, 0.60, position.x));
  { vec4 gp, gd; guide(position.z, position.x, gp, gd); float gf = clamp(position.x, 0.0, 1.0) * ${(WALL_PART - 1).toFixed(1)}, gi = min(floor(gf), ${(WALL_PART - 2).toFixed(1)}); int gk = int(position.z + 0.5) * ${WALL_PART} + int(gi); vec2 lie = mix(uG[gk], uG[gk + 1], gf - gi); float in_ = dot(p.xz - gp.xz, normalize(gd.xz + 1e-5)); vFoot = p.y - gp.y - in_ * (in_ < 0.0 ? lie.x : lie.y); }
  vec4 mvPosition = viewMatrix * vec4(p, 1.0); window(mvPosition, 0.0); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
precision highp float; ${LANE_FRAG}varying vec3 vH; varying float vFoot; varying vec3 vS;
uniform vec3 uSunDir, uSun, uAmb; uniform float uFade, uIn; varying vec3 vP; varying vec3 vN; varying vec3 vL; varying vec3 vQ;
#include <fog_pars_fragment>
${NOISE}
void main() {
  vec3 v = normalize(cameraPosition - vP), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
  float rim = abs(dot(n, v));
  // small billows on the big ones: three more sizes, from the height of the noise around this point
  vec3 q = vL * 0.62; float g0 = dome(q), g1 = dome((TURN * q) * 2.6 + 5.0), g = g0 * 0.6 + g1 * 0.4;
  vec3 dx = dFdx(vP), dy = dFdy(vP); vec3 r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1), rough = 0.35, hh = (g0 * 0.75 + g1 * 0.24) * rough;
  vec3 gr = (dFdx(hh) * r1 + dFdy(hh) * r2) * sign(det); float ad = abs(det) + 1e-7;
  // from within a few metres it is only drifting powder: the shape of the billows melts away, light and dark come from soft swirls
  float close = 1.0 - 0.38 * smoothstep(12.0, 45.0, distance(cameraPosition, vP)); n = normalize(mix(n - clamp(gr / ad, -1.6, 1.6), vec3(n.x * 0.3, 1.0, n.z * 0.3), close * 0.85) + 1e-5);
  float swirl = n3(vL * 0.13 + 3.0) * 0.6 + n3(vL * 0.37 + 9.0) * 0.4;
  float al = mix(1.0, smoothstep(0.02, 0.55, min(rim, abs(dot(normalize(vS), v)) * 1.25) + (g - 0.55) * 0.5), max(smoothstep(0.30, 0.85, vQ.y), smoothstep(42.0, 22.0, distance(cameraPosition, vP)))) * smoothstep(0.0, 0.10, vQ.y) * uFade * vQ.z * ${SEEN};
  // it melts into the ground, and right in front of the camera it is only thin powder, never a bare wall
  al *= smoothstep(0.0, 3.2, vFoot + swirl * 1.6 - 0.5) * smoothstep(4.0, 20.0, distance(cameraPosition, vP) + (swirl - 0.5) * 16.0);
  // from inside the wave there is no body to be seen at all, only powder all around
  al *= 1.0 - uIn * smoothstep(130.0, 70.0, distance(cameraPosition, vP));
#ifdef SOFT
  if (al > 0.62 || al < 0.01) discard;
#else
  if (al <= 0.62) discard;
#endif
  float d = clamp(dot(n, uSunDir) * 0.55 + 0.45, 0.0, 1.0), h = clamp(vQ.y, 0.0, 1.0);
  // creases and the foot are darker, the crest is bright
  float ao = mix(0.92, 1.0, smoothstep(0.30, 0.84, vQ.x)) * mix(0.97, 1.02, smoothstep(0.2, 0.85, g)) * mix(0.70, 1.06, smoothstep(0.0, 0.80, h)); ao = mix(ao, mix(0.80, 1.03, smoothstep(0.05, 0.75, h * 0.6 + swirl * 0.5)), close);   // hardly any contrast: where it shows between the clouds it must not look like a hole
  vec3 alb = mix(vec3(0.80, 0.86, 0.94), vec3(0.97, 0.98, 1.0), smoothstep(0.25, 0.9, ao));
  float thin = pow(1.0 - rim, 2.0) * max(dot(-v, uSunDir), 0.0);
  vec3 col = alb * (uSun * (0.16 + d * d * 0.95 + thin * 0.4 * smoothstep(0.5, 1.0, h)) + uAmb * (0.98 + 0.22 * n.y)) * ao;
  gl_FragColor = vec4(col, 1.0);
  ${FOG_APPLY}
#ifdef SOFT
  gl_FragColor *= al / 0.62;
#endif
}`;

// ---- the skin of clouds
const CLOUD_VERT = /* glsl */`
precision highp float;
attribute vec4 c0, c1;   // piece, place along it, start of its way, size · turn, speed, picture, shade
uniform vec3 uSunDir; uniform vec2 uG[${WALL_N}];   // slope of the ground behind and in front of every guide place
${GUIDE}
${WINDOW}
varying vec4 vG; varying vec2 vUv; varying vec3 vW, vU; varying vec4 vC; flat varying vec2 vF;   // vF: picture, seen near the camera or not · light from the sun and from the sky from three sides · shade, back light, height above the ground, erosion · picture
#include <fog_pars_vertex>
void main() {
  float part = mod(c0.x, 3.0), foot = step(2.5, c0.x), arm = 1.0 - step(0.5, part) * step(part, 1.5), t = fract(c0.z + uRoll * 0.085 * c1.y), cycle = floor(c0.z + uRoll * 0.085 * c1.y); vec4 p, d; float along = fract(c0.y + cycle * 0.381);
  guide(part, along, p, d); vec2 dir = normalize(d.xz + 1e-5); float end = mix(1.0, smoothstep(1.0, 0.45, along), arm), H = p.w * mix(0.45, 1.0, end), rear = uRear * (1.0 - arm) * (1.0 - foot) * step(0.42, fract(c0.w * 7.31)), a = mix(mix(-0.02, 0.66, t), mix(1.02, 0.46, t), rear), th = a * 3.1416, c = cos(th), s = max(sin(th), 0.0), in_ = (c > 0.0 ? c * 0.40 : c * 1.0) + 0.38 * s * s;
  float gf = along * ${(WALL_PART - 1).toFixed(1)}, gi = min(floor(gf), ${(WALL_PART - 2).toFixed(1)}); int gk = int(part + 0.5) * ${WALL_PART} + int(gi); vec2 lie = mix(uG[gk], uG[gk + 1], gf - gi);
  // the foot: smaller clouds that tumble out over the ground in front (on the slopes: down towards the road)
  if (foot > 0.5) { in_ = uRear * (1.0 - arm) > 0.5 && fract(c0.w * 5.17) > 0.35 ? mix(-0.80, -1.25, t) : mix(0.30, 0.74, t); s = 0.03 + 0.15 * sin(t * 3.1416) * c0.w; }
  float grow = smoothstep(0.0, 0.22, t) * smoothstep(1.0, 0.80, t), size = min(H, 23.0) * mix(0.28, 0.52, c0.w) * mix(1.0, 0.52, foot) * (0.35 + 0.65 * grow) * step(0.001, grow);
  vec3 w = p.xyz + vec3(dir.x * in_, s * (0.82 + 0.16 * c0.w) + foot * arm * max(in_ - 0.36, 0.0) * lie.y, dir.y * in_) * H;
  vec4 mv = viewMatrix * vec4(w, 1.0); float turn = c1.x + (t - 0.5) * 0.9 * sign(c1.x - 3.14), S = sin(turn), K = cos(turn); vec2 r = vec2(K, S), u = vec2(-S, K);
  float near = smoothstep(size * 0.55, size * 1.9, -mv.z);
  mv.xy += (r * position.x + u * position.y) * size * 1.28; vec3 wp = transpose(mat3(viewMatrix)) * mv.xyz + cameraPosition;
  vec3 sv = mat3(viewMatrix) * uSunDir, eye = normalize(mv.xyz);
  // against the sun the sky and the bright snow round about light the clouds from above: every billow keeps a bright top and a cool underside
  float back_ = smoothstep(0.05, 0.6, dot(eye, sv)); vec3 lit = normalize(mix(sv, normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0) - eye * 0.45 + vec3(0.35, 0.0, 0.0)), back_ * 0.85)); vec3 l = vec3(dot(lit.xy, r), dot(lit.xy, u), lit.z) * mix(1.0, 0.80, back_);
  vW = max(vec3(dot(l, vec3(0.7071, 0.4082, 0.5774)), dot(l, vec3(-0.7071, 0.4082, 0.5774)), dot(l, vec3(0.0, -0.8165, 0.5774))), 0.0); vW *= vW;
  vec3 uv3 = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), k = normalize(vec3(dot(uv3.xy, r), dot(uv3.xy, u), uv3.z + 0.35)); vU = max(vec3(dot(k, vec3(0.7071, 0.4082, 0.5774)), dot(k, vec3(-0.7071, 0.4082, 0.5774)), dot(k, vec3(0.0, -0.8165, 0.5774))), 0.0); vU *= vU;   // the sky lights them from above, also against the sun
  float tow = max(dot(normalize(mv.xyz), sv), 0.0); tow *= tow;
  vUv = position.xy * 0.5 + 0.5; float up_ = smoothstep(0.35, 1.0, s) * (0.6 + 0.4 * c); vC = vec4(c1.w * mix(1.0, mix(0.62, 1.20, smoothstep(0.02, 0.80, s * (1.0 - 0.45 * foot))), (1.0 - uRear) * (1.0 - arm)) * mix(mix(0.66, 0.84, uRear), 1.0, max(foot * 0.55, smoothstep(0.0, 0.85, s))), (0.10 + 0.80 * tow * tow) * up_, 0.0, 1.0 - grow * uGrow); vG = vec4(dot(wp.xz - p.xz, dir), wp.y - p.y, lie); vF = vec2(mix(c1.z, c1.z + 7.0, t), near * smoothstep(0.0, 0.75, end));   // the ends of the arms are thin air
  vec4 mvPosition = mv; window(mv, size); gl_Position = projectionMatrix * mv;
  // a cloud is a ball, not a card: its depth is that of the side facing the camera, so the solid core behind it does not cut it into shapes
  { vec4 q = projectionMatrix * vec4(0.0, 0.0, min(mv.z + size * 1.05, -0.5), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }
  if (grow * near < 0.02 || H < 0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <fog_vertex>
}`.replace('uniform vec3 uSunDir;', 'uniform vec3 uSunDir; uniform float uGrow; uniform float uRear;');
const CLOUD_FRAG = /* glsl */`
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray tAtlas, tMotion; uniform vec3 uSun, uAmb; varying vec3 vH;
${LANE_FRAG}varying vec2 vUv; varying vec3 vW, vU; varying vec4 vC, vG; flat varying vec2 vF;
#include <fog_pars_fragment>
vec4 cell(vec2 uv, float f) { uv = clamp(uv, vec2(0.006), vec2(0.994)); return texture(tAtlas, vec3((mod(f, 4.0) + uv.x) * 0.25, (floor(f * 0.25) + 1.0 - uv.y) * 0.25, ${LAYER.BILLOW}.0)); }
vec2 motion(vec2 uv, float f) { uv = clamp(uv, vec2(0.02), vec2(0.98)); return (texture(tMotion, vec3((mod(f, 4.0) + uv.x) * 0.25, (floor(f * 0.25) + 1.0 - uv.y) * 0.25, ${LAYER.BILLOW}.0)).rg - 0.50196) * vec2(0.5, -0.5); }
float hP(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// round bites of different size out of the outline, so no two clouds have the same shape
float puff(vec2 p) { vec2 i = floor(p), f = fract(p); float m = 0.0; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), d = g + 0.15 + 0.7 * vec2(hP(i + g), hP(i + g + 19.7)) - f; m = max(m, 1.0 - dot(d, d)); } return m; }
void main() {
  float f0 = floor(vF.x), k = vF.x - f0, f1 = min(f0 + 1.0, 15.0);
  vec4 t = mix(cell(vUv - motion(vUv, f0) * k, f0), cell(vUv + motion(vUv, f1) * (1.0 - k), f1), k);
  float al = clamp((t.a - vC.w * 0.95) / max(1.0 - vC.w * 0.95, 0.05), 0.0, 1.0) * smoothstep(-0.2, 2.2, vG.y - vG.x * (vG.x < 0.0 ? vG.z : vG.w));
  vec2 eb = min(vUv, 1.0 - vUv); al *= smoothstep(0.0, 0.09, min(eb.x, eb.y)) * smoothstep(0.92, 0.50, length(vUv - 0.5) * 2.0 + (puff(vUv * 5.0 + vF.x * 0.13 + vC.x * 40.0) - 0.5) * 0.62);   // nothing may reach the border of its picture, and the corners are rounded off along its own bumps
  al = smoothstep(0.0, 1.0, al * 1.05); al = (1.0 - pow(1.0 - min(al, 0.996), vF.y * vF.y)) * smoothstep(0.0, 0.25, vF.y) * ${SEEN}; if (al < 0.012) discard;   // close to the camera a cloud loses its edges first, not all of it at once
  // the light of the sun, the glow that comes through the thin crest when it stands behind the cloud, and the sky from above
  float thin = 1.0 - t.a, sky = dot(t.rgb, vU), sun = dot(t.rgb, vW) * 1.05 + vC.y * (0.30 + 0.45 * thin + 0.35 * sky); sun = max(sun, 0.06) + 0.08 + 0.36 * sky * sky;
  // snow, not smoke: the shaded side is a clear cold blue, the lit side slightly warm
  float amb = 0.48 + 0.90 * sky; vec3 tone = mix(vec3(0.90, 0.97, 1.09), vec3(1.02, 1.0, 0.975), smoothstep(0.05, 0.85, sky + 0.35 * sun));
  gl_FragColor = vec4(tone * (uSun * sun + uAmb * amb) * vC.x, 1.0);
  ${FOG_APPLY}
  gl_FragColor *= al;
}`;

export class SnowWall {
  readonly mesh = new THREE.Group(); private readonly mats: THREE.ShaderMaterial[] = []; private readonly geo: THREE.BufferGeometry; private readonly puffs: THREE.InstancedBufferGeometry;
  /** Set these before every frame: place on the ground, height there, direction towards the racers. */
  readonly points = Array.from({ length: WALL_N }, () => ({ x: 0, y: 0, z: 0, h: 0, dx: 0, dz: 1, back: 0, front: 0 }));
  private readonly G = Array.from({ length: WALL_N }, () => new THREE.Vector2());
  private readonly P = Array.from({ length: WALL_N }, () => new THREE.Vector4()); private readonly D = Array.from({ length: WALL_N }, () => new THREE.Vector4(0, 0, 1, 0));
  /** 1 = the camera is behind the front: clouds must cover the back of the wave as well. */
  private readonly rear = { value: 0 };
  /** 1 = the camera is inside the wave. */
  private readonly in_ = { value: 0 };
  private readonly roll_ = { value: 0 }; private readonly fade_ = { value: 0 }; private fade = 0; private roll = 0; private want = false;
  private readonly c0: Float32Array; private readonly c1: Float32Array; private readonly order: { k: number; z: number }[]; private sorted = -1;
  constructor(assets: FxAssets, light: FxLight, quality: 0 | 1 | 2, hero: THREE.Vector3, lane: THREE.Vector4) {
    const nu = [44, 66, 96][quality], na = [20, 30, 44][quality], pos: number[] = [], idx: number[] = [];
    for (let part = 0; part < 3; part++) {
    const base = pos.length / 3;
    for (let j = 0; j <= na; j++) for (let i = 0; i <= nu; i++) { const t = j / na; pos.push(i / nu, t < 0.74 ? t / 0.74 * 0.56 : 0.56 + (t - 0.74) / 0.26 * 0.44, part); }   // most rows on the side that is seen
    for (let j = 0; j < na; j++) for (let i = 0; i < nu; i++) { const k = base + j * (nu + 1) + i, m = k + nu + 1; idx.push(k, k + 1, m, k + 1, m + 1, m); }
    }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    for (const soft of [false, true]) {
      const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines: soft ? { SOFT: 1 } : {}, fog: true, toneMapped: false, side: THREE.DoubleSide, uniforms: { ...fogUniforms(), ...lightUniforms(light), uP: { value: this.P }, uD: { value: this.D }, uG: { value: this.G }, uRoll: this.roll_, uHero: { value: hero }, uLane: { value: lane }, uFade: this.fade_, uIn: this.in_ },
        ...(soft ? { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {}) }); m.name = soft ? 'fx-snowwall-rim' : 'fx-snowwall';
      const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = m.name; o.renderOrder = soft ? 1 : 0; this.mats.push(m); this.mesh.add(o); if (!soft) o.onBeforeRender = (_r, _s, cam) => this.inside(cam);
    }
    // clouds: evenly spread over each piece and over their way up, so there is never a bald spot
    const per = [40, 70, 120][quality], side = Math.round(per * 1.5), c0: number[] = [], c1: number[] = [], h = (n: number): number => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
    for (let part = 0; part < 3; part++) for (let i = 0; i < (part === 1 ? per : side); i++) { const n = part * 200 + i; c0.push(part, (i * 0.7549 + h(n) * 0.02) % 1, (i * 0.5698 + h(n + 7)* 0.03) % 1, h(n + 13)); c1.push(h(n + 19) * 6.283, 0.8 + 0.45 * h(n + 23), 1 + 6 * h(n + 29), 0.90 + 0.12 * h(n + 31)); }
    const foot = per * 0.45 | 0; for (let part = 0; part < 3; part++) for (let i = 0; i < foot; i++) { const n = 500 + part * 100 + i; c0.push(part + 3, (i * 0.7549 + h(n) * 0.02) % 1, (i * 0.5698 + h(n + 7) * 0.03) % 1, h(n + 13)); c1.push(h(n + 19) * 6.283, 1.3 + 0.8 * h(n + 23), 1 + 6 * h(n + 29), 0.94 + 0.10 * h(n + 31)); }
    const all = per + side * 2 + foot * 3;
    const q = this.puffs = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
    q.setAttribute('c0', new THREE.InstancedBufferAttribute(new Float32Array(c0), 4)); q.setAttribute('c1', new THREE.InstancedBufferAttribute(new Float32Array(c1), 4)); q.instanceCount = all;
    this.c0 = new Float32Array(c0); this.c1 = new Float32Array(c1); this.order = Array.from({ length: all }, (_, k) => ({ k, z: 0 }));
    for (const n of ['c0', 'c1']) (q.getAttribute(n) as THREE.InstancedBufferAttribute).setUsage(THREE.DynamicDrawUsage);
    {
      const m = new THREE.ShaderMaterial({ vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, fog: true, toneMapped: false, side: THREE.DoubleSide, uniforms: { ...fogUniforms(), ...lightUniforms(light), uP: { value: this.P }, uD: { value: this.D }, uG: { value: this.G }, uRoll: this.roll_, uHero: { value: hero }, uLane: { value: lane }, uGrow: this.fade_, uRear: this.rear, tAtlas: { value: assets.atlas }, tMotion: { value: assets.motion } },
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }); m.name = 'fx-snowcloud';
      const o = new THREE.Mesh(q, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = m.name; o.renderOrder = 2; this.mats.push(m); this.mesh.add(o);
      o.onBeforeRender = (_r, _s, cam) => this.sort(cam);
    }
    this.mesh.matrixAutoUpdate = false; this.mesh.visible = false; this.mesh.name = 'fx-snowwall';
  }
  private inside(cam: THREE.Camera): void {
    const e = cam.matrixWorld.elements, mid = WALL_PART + (WALL_PART >> 1), mp = this.P[mid], md = this.D[mid], off = (e[12] - mp.x) * md.x + (e[14] - mp.z) * md.z, L = Math.max(mp.w, 4) / 16;
    this.in_.value = smoothstep(9 * L, 1, off) * smoothstep(-95 * L, -60 * L, off);
  }
  /** Clouds far away first. The same way over the wall as in the shader, only coarser. */
  private sort(cam: THREE.Camera): void {
    if (this.sorted === this.roll) return; this.sorted = this.roll;
    const e = cam.matrixWorld.elements, mid = WALL_PART + (WALL_PART >> 1), mp = this.P[mid], md = this.D[mid], rear = this.rear.value = (e[12] - mp.x) * md.x + (e[14] - mp.z) * md.z < 0 ? 1 : 0;
    const fx = -e[8], fy = -e[9], fz = -e[10], roll = this.roll_.value * 0.085, A = this.c0, B = this.c1, fr = (v: number): number => v - Math.floor(v);
    for (const o of this.order) {
      const i = o.k * 4, w = A[i + 2] + roll * B[i + 1], t = fr(w), u = fr(A[i + 1] + Math.floor(w) * 0.381) * (WALL_PART - 1), n = Math.min(WALL_PART - 2, Math.floor(u)), k = (A[i] % 3) * WALL_PART + n, f = u - n, p = this.P[k], q = this.P[k + 1], d = this.D[k], g = this.D[k + 1];
      const H = p.w + (q.w - p.w) * f, ft = A[i] > 2.5, front = A[i] % 3 === 1, th = (rear && front && !ft && fr(A[i + 3] * 7.31) >= 0.42 ? 1.02 - 0.56 * t : 0.68 * t - 0.02) * Math.PI, c = Math.cos(th), s = ft ? 0.1 : Math.max(0, Math.sin(th)), into = (ft ? (rear && front && fr(A[i + 3] * 5.17) > 0.35 ? -0.8 - 0.45 * t : 0.3 + 0.44 * t) : (c > 0 ? c * 0.4 : c) + 0.38 * s * s) * H;
      o.z = (p.x + (q.x - p.x) * f + (d.x + (g.x - d.x) * f) * into) * fx + (p.y + (q.y - p.y) * f + s * 0.9 * H) * fy + (p.z + (q.z - p.z) * f + (d.z + (g.z - d.z) * f) * into) * fz;
    }
    this.order.sort((a, b) => b.z - a.z);
    const a0 = this.puffs.getAttribute('c0') as THREE.InstancedBufferAttribute, a1 = this.puffs.getAttribute('c1') as THREE.InstancedBufferAttribute;
    this.order.forEach((o, n) => { for (let q = 0; q < 4; q++) { a0.array[n * 4 + q] = A[o.k * 4 + q]; a1.array[n * 4 + q] = B[o.k * 4 + q]; } }); a0.needsUpdate = a1.needsUpdate = true;
  }
  /** Call after filling `points` for as long as the avalanche runs. grow 0..1 = how far it has risen. */
  show(grow: number): void {
    this.want = true; let along = 0;
    this.points.forEach((q, i) => { const o = this.points[i - 1]; if (i % WALL_PART === 0) along = 100 * (i / WALL_PART); else along += Math.hypot(q.x - o.x, q.z - o.z); this.P[i].set(q.x, q.y, q.z, Math.max(0.01, q.h * grow)); this.D[i].set(q.dx, 0, q.dz, along); this.G[i].set(q.back, q.front); });
  }
  update(dt: number): void {
    const on = this.want; if (dt > 0) this.want = false; this.roll += dt * 2.2;
    this.fade = Math.max(0, Math.min(1, this.fade + (on ? dt * 1.6 : -dt * 0.7)));
    // sinks back into the ground when it comes to rest
    if (!on) for (const p of this.P) p.w *= Math.exp(-0.5 * dt);
    this.roll_.value = this.roll % 256; this.fade_.value = this.fade; this.mesh.visible = this.fade > 0.01;
  }
  clear(): void { this.fade = 0; this.want = false; this.mesh.visible = false; }
  dispose(): void { this.geo.dispose(); this.puffs.dispose(); for (const m of this.mats) m.dispose(); }
}

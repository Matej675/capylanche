// Snow, packed piste, blue ice and rock in one shader. Which one you see depends on per-vertex weights, slope and noise,
// so transitions are natural instead of hard texture borders.
import * as THREE from 'three';

export interface GroundTextures { snow: THREE.Texture; groomed: THREE.Texture; rockD: THREE.Texture; rockN: THREE.Texture; ice: THREE.Texture; iceN: THREE.Texture; glint: THREE.Texture }

export interface GroundLook {
  snow: THREE.ColorRepresentation; snowShade: THREE.ColorRepresentation; rock: THREE.ColorRepresentation; iceDeep: THREE.ColorRepresentation; iceLight: THREE.ColorRepresentation;
  sparkle: number; sss: number;
}

let shared: Promise<GroundTextures> | null = null;
/** Menus and races use the same pictures, so they are loaded and kept only once. */
export function loadGroundTextures(base: string, aniso: number, load: (url: string, srgb: boolean) => Promise<THREE.Texture>): Promise<GroundTextures> {
  return shared ??= loadGround(base, aniso, load).catch((e: unknown) => { shared = null; throw e; });
}
async function loadGround(base: string, aniso: number, load: (url: string, srgb: boolean) => Promise<THREE.Texture>): Promise<GroundTextures> {
  const t = async (n: string, srgb = false, ext = 'webp'): Promise<THREE.Texture> => { const q = await load(`${base}textures/world/${n}.${ext}`, srgb); q.wrapS = q.wrapT = THREE.RepeatWrapping; q.anisotropy = aniso; return q; };
  const [snow, groomed, rockD, rockN, ice, iceN, glint] = await Promise.all([t('snow'), t('groomed'), t('rock_d', true), t('rock_n'), t('ice'), t('ice_n'), t('glint', false, 'png')]);
  glint.magFilter = THREE.NearestFilter; glint.minFilter = THREE.NearestMipmapNearestFilter;
  return { snow, groomed, rockD, rockN, ice, iceN, glint };
}

export interface GroundMaterial extends THREE.MeshStandardMaterial { ground: { uTime: THREE.IUniform<number>; uSunDir: THREE.IUniform<THREE.Vector3>; uSunCol: THREE.IUniform<THREE.Color>; uCrack: THREE.IUniform<number>; uFresh: THREE.IUniform<number>; uInside: THREE.IUniform<THREE.Vector4> } }

/** `road` = mesh has the aRoad attribute (metres along/right) for piste grooves. */
export function groundMaterial(tx: GroundTextures, look: GroundLook, sunDir: THREE.Vector3, sunCol: THREE.Color, road: boolean, detail: 0 | 1 | 2, inside: THREE.Vector4 | null = null): GroundMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 }) as GroundMaterial;
  const lin = (c: THREE.ColorRepresentation): THREE.Color => new THREE.Color(c);
  const u = {
    uTime: { value: 0 }, uSunDir: { value: sunDir }, uSunCol: { value: sunCol }, uCrack: { value: 0 }, uFresh: { value: 0 }, uInside: { value: inside ?? new THREE.Vector4(0, 0, 0, 1) },
    tSnow: { value: tx.snow }, tGroomed: { value: tx.groomed }, tRockD: { value: tx.rockD }, tRockN: { value: tx.rockN }, tIce: { value: tx.ice }, tIceN: { value: tx.iceN }, tGlint: { value: tx.glint },
    cSnow: { value: lin(look.snow) }, cShade: { value: lin(look.snowShade) }, cRock: { value: lin(look.rock) }, cIceD: { value: lin(look.iceDeep) }, cIceL: { value: lin(look.iceLight) }, uSparkle: { value: look.sparkle }, uSss: { value: look.sss },
  };
  m.ground = u;
  m.defines = { ...m.defines, ...(road ? { ROAD: '' } : {}), ...(inside ? { INSIDE: '' } : {}), DETAIL: detail };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */`#include <common>
      attribute vec4 aW; varying vec4 vW; varying vec3 vWp; varying vec3 vWn;
      #ifdef INSIDE
      attribute vec3 aLit; attribute vec2 aArc; varying vec3 vLit; varying vec2 vArc;
      #endif
      #ifdef ROAD
      attribute vec3 aRoad; attribute float aBare; varying vec3 vRoad; varying float vBare;
      #endif`)
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
      vW = aW; vWp = (modelMatrix * vec4(position, 1.0)).xyz; vWn = normal;
      #ifdef INSIDE
      vLit = aLit; vArc = aArc;
      #endif
      #ifdef ROAD
      vRoad = aRoad; vBare = aBare;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec4 vW; varying vec3 vWp; varying vec3 vWn;
      #ifdef INSIDE
      varying vec3 vLit; varying vec2 vArc;
      #endif
      #ifdef ROAD
      varying vec3 vRoad; varying float vBare;
      #endif
      uniform sampler2D tSnow, tGroomed, tRockD, tRockN, tIce, tIceN, tGlint;
      uniform vec3 cSnow, cShade, cRock, cIceD, cIceL, uSunDir, uSunCol; uniform float uSparkle, uSss, uCrack, uTime, uFresh; uniform vec4 uInside; float gAo, gGlint;
      vec3 gN; float gRough; vec3 gGlow; float gIce, gMirror; float gSnowW;
      vec3 bend(vec3 n, vec2 t) { vec3 T = normalize(vec3(1.0, 0.0, 0.0) - n * n.x); vec3 B = cross(T, n); return normalize(n + T * t.x - B * t.y); }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      {
        vec3 N = normalize(vWn); vec3 V = normalize(cameraPosition - vWp); float dist = length(cameraPosition - vWp);
        float near = 1.0 - smoothstep(18.0, 70.0, dist), mid = 1.0 - smoothstep(90.0, 420.0, dist);
        vec2 p = vWp.xz; bool hang = false; float col_ = 0.0;
        #ifdef ROAD
        // faces that hang straight down (the back of a jump, the frozen fall) are drawn from the side, otherwise the pattern would smear
        vec3 Ng = cross(dFdx(vWp), dFdy(vWp)); bool wall_ = vRoad.z > 20.0; bool drop_ = fwidth(vRoad.x) < 0.2 * (length(dFdx(vWp)) + length(dFdy(vWp))); hang = wall_ || ((abs(vRoad.z) < 1.02 || drop_) && abs(Ng.y) < 0.24 * length(Ng));   // the steep sides of the half-pipe run along the road and are no such faces
        if (hang) { float x_ = vRoad.y == 0.0 ? (abs(Ng.x) > abs(Ng.z) ? vWp.z : vWp.x) : vRoad.y; col_ = textureLod(tSnow, vec2(x_ * 0.21, vWp.y * 0.018), 3.0).z; p = vec2(x_ + (col_ - 0.5) * 1.4, vWp.y * 0.32); }
        #endif
        #if defined(INSIDE) && !defined(ROAD)
        p = vArc;                                         // walls and ceiling are unrolled, so no pattern gets stretched
        #endif
        // --- snow, three scales so nothing repeats visibly
        vec3 sA = texture2D(tSnow, p * 0.17).xyz, sC = texture2D(tSnow, mat2(0.6, 0.8, -0.8, 0.6) * p * 0.0137).xyz;
        vec2 t = (sA.xy - 0.5) * 1.5 * mix(0.35, 1.0, mid) + (sC.xy - 0.5) * 1.1;
        float macro = sC.z, h = sA.z * 0.6 + macro * 0.4;
        #if DETAIL > 0
        vec3 sB = texture2D(tSnow, mat2(0.8, -0.6, 0.6, 0.8) * p * 0.71).xyz; t += (sB.xy - 0.5) * 1.7 * near; h += (sB.z - 0.5) * 0.5 * near;
        #endif
        vec3 alb = mix(cShade, cSnow, clamp(0.35 + h * 0.75, 0.0, 1.0)); float rough = 0.86;
        #ifdef ROAD
        float packed_ = hang ? 0.0 : vW.w;
        if (packed_ > 0.01) {
          // piste: compressed, slightly darker, combed along the direction of travel, worn in the middle
          vec3 g = texture2D(tGroomed, vRoad.yx * vec2(0.115, 0.035)).xyz; float wear = 1.0 - smoothstep(0.15, 0.95, abs(vRoad.z));
          vec3 g2 = texture2D(tGroomed, vRoad.yx * vec2(0.31, 0.022) + 0.37).xyz;
          float cord = sin(vRoad.y * 6.2832 / 0.34) * 0.5 + 0.5; float cordW = near * (0.55 - 0.4 * wear) * smoothstep(0.2, 0.7, macro + 0.2);
          vec2 tr = (g.xy - 0.5) * 0.7 + (g2.xy - 0.5) * 0.55 + vec2(cos(vRoad.y * 6.2832 / 0.34) * 0.32 * cordW, 0.0);
          t = mix(t, t * 0.6 + tr * 1.25, packed_);
          vec3 road = mix(cShade * 0.93, cSnow, clamp(0.02 + g.z * 0.36 + g2.z * 0.27 + h * 0.36 + cord * cordW * 0.22, 0.0, 1.0)) * mix(1.0, 0.94, wear);
          alb = mix(alb, road, packed_ * 0.9); rough = mix(rough, 0.62 - 0.16 * wear, packed_);
        }
        #endif
        #ifdef ROAD
        // a line of blue dye along both sides, sprayed by hand, like on a real downhill course
        float side_ = abs(vRoad.y), toEdge = side_ / max(abs(vRoad.z), 0.02) - side_, w_ = fwidth(vRoad.y) * 0.7;
        float dye = (1.0 - smoothstep(0.13, 0.20 + w_, abs(toEdge - 0.62))) * step(0.3, abs(vRoad.z)) * (1.0 - vBare) * clamp(0.38 + h * 0.75, 0.0, 1.0) * clamp(0.32 / (0.32 + w_), 0.35, 1.0);
        #endif
        float iceW = hang ? smoothstep(0.0, 0.12, vW.x) : vW.x, rockW = vW.y, pow_ = vW.z;
        alb = mix(alb, cSnow * 1.02, pow_ * 0.6); rough = mix(rough, 0.95, pow_);
        // --- rock where it is steep or painted, snow keeps lying in the hollows
        float steep = 1.0 - smoothstep(0.60, 0.77, N.y + (macro - 0.5) * 0.24 + (h - 0.5) * 0.10);
        #if defined(INSIDE) && !defined(ROAD)
        steep = 0.0;                                      // in the caves only painted rock counts: snow drifts lean against steep walls there
        #endif
        #ifdef ROAD
        rockW = vRoad.z > 20.0 ? rockW : hang ? 0.0 : clamp(max(rockW, steep), 0.0, 1.0); if (vRoad.z > 20.0) iceW = vW.x;
        #else
        rockW = clamp(max(rockW, steep), 0.0, 1.0);
        #endif
        #ifdef ROAD
        if (vRoad.x < -0.001) rockW = 0.0;               // crevasses and their snow lips: no rock
        #endif
        gGlint = 0.0; gGlow = vec3(0.0); vec3 nrm = bend(N, t); float snowy = 1.0;
        #if DETAIL > 0
        if (rockW > 0.02) {
          vec3 b = pow(abs(N), vec3(4.0)); b /= b.x + b.y + b.z; float sc = 0.085;
          vec3 c1 = texture2D(tRockD, vWp.zy * sc).rgb * b.x + texture2D(tRockD, vWp.xy * sc).rgb * b.z + texture2D(tRockD, p * sc).rgb * b.y;
          vec3 n1 = texture2D(tRockN, vWp.zy * sc).xyz, n2 = texture2D(tRockN, vWp.xy * sc).xyz;
          vec3 big = texture2D(tRockN, (abs(N.x) > abs(N.z) ? vWp.zy : vWp.xy) * 0.021).xyz;
          #ifndef INSIDE
          // seen from afar the same rock in large: buttresses and gullies that run down the face, instead of a fine sprinkle
          float fk = smoothstep(90.0, 330.0, length(cameraPosition - vWp));
          if (fk > 0.0) {
            vec2 ux = vec2(vWp.z, vWp.y * 0.55) * 0.0135, uz = vec2(vWp.x, vWp.y * 0.55) * 0.0135; vec3 l1 = texture2D(tRockN, ux).xyz, l2 = texture2D(tRockN, uz).xyz;
            n1 = mix(n1, l1, fk); n2 = mix(n2, l2, fk); c1 = mix(c1, texture2D(tRockD, ux).rgb * (b.x + b.y * 0.5) + texture2D(tRockD, uz).rgb * (b.z + b.y * 0.5), fk * 0.85);
          }
          #endif
          vec3 rn = normalize(N + (vec3(0.0, n1.y - 0.5, n1.x - 0.5) * b.x + vec3(n2.x - 0.5, n2.y - 0.5, 0.0) * b.z) * 2.6 + vec3(big.x - 0.5, big.y - 0.5, big.x - 0.5) * 1.1);
          #ifdef INSIDE
          { vec3 n3 = texture2D(tRockN, p * sc).xyz; float up = smoothstep(0.5, 0.8, abs(N.y)); rn = normalize(mix(rn, N + vec3(n3.x - 0.5, 0.0, n3.y - 0.5) * 2.0, up)); }
          #endif
          float rh = mix(n2.z, n1.z, b.x) * 0.6 + big.z * 0.5;
          float ledge = smoothstep(0.32, 0.62, rn.y + (sA.z - 0.5) * 0.35 - rh * 0.12);           // snow on every ledge
          #ifdef INSIDE
          ledge *= clamp(vW.z * 2.0, 0.0, 1.0);                                                  // no snow falls inside the mountain
          #endif
          float k = smoothstep(0.25, 0.75, rockW + (rh - 0.5) * 0.7) * (1.0 - ledge * 0.92);
          vec3 rc = c1 * cRock * (0.45 + rh * 0.95) * (0.75 + 0.5 * big.z);
          alb = mix(alb, rc, k); nrm = normalize(mix(nrm, rn, k)); rough = mix(rough, 0.82, k); snowy = 1.0 - k;
        }
        #else
        if (rockW > 0.02) { vec3 rc = texture2D(tRockD, (abs(N.x) > abs(N.z) ? vWp.zy : vWp.xy) * 0.06).rgb * cRock; float k = smoothstep(0.35, 0.7, rockW); alb = mix(alb, rc, k); rough = mix(rough, 0.85, k); snowy = 1.0 - k; }
        #endif
        // --- blue ice: cracks on top, a second pattern below that moves with the view
        gIce = 0.0;
        if (iceW > 0.01) {
          // Three layers of real, cracked lake ice: a crisp network on top, big plates half a metre down and a dark one far below. The lower ones slide along with the view.
          // Steep sides are drawn from the side, so that no crack is ever stretched.
          vec3 in_ = V / max(dot(V, N), 0.24); in_ -= N * dot(in_, N); float sd = 0.0;
          #if defined(INSIDE) && !defined(ROAD)
          vec2 p1 = p, p2 = p;
          #else
          vec2 p1 = p, p2 = p; if (!hang) { p1 = p - in_.xz * 0.55; p2 = p - in_.xz * 1.9; sd = smoothstep(0.80, 0.62, N.y); }
          #endif
          vec2 q = p * 0.115; vec3 i1 = texture2D(tIce, q).xyz, in1 = texture2D(tIceN, q).xyz; vec3 dp = texture2D(tIce, p1 * 0.074 + 0.31).xyz; float dp2 = texture2D(tIce, p2 * 0.031 + 0.7).x;
          #if !(defined(INSIDE) && !defined(ROAD))
          // Walls: seen from the side, along x and along z, and melted into each other where the wall turns. The layers below slide along with the
          // view only a little and in the plane of the picture: measured on the uneven surface itself they used to swirl like marble.
          float strata = 0.5, ledge_ = 0.0, softW = 0.0, fineW = 0.0, bigW = 0.0, busy_ = 0.0;
          if (sd > 0.01) {
            float wz = smoothstep(-0.16, 0.16, abs(N.z) - abs(N.x)); vec3 a1 = vec3(0.0), an = vec3(0.0), ap = vec3(0.0); float a2 = 0.0, as_ = 0.0, al_ = 0.0; vec3 gx = dFdx(vWp), gy = dFdy(vWp);
            for (int ax_ = 0; ax_ < 2; ax_++) { float w_ = ax_ == 0 ? 1.0 - wz : wz; if (w_ < 0.004) continue;
              vec2 u_ = ax_ == 0 ? vWp.zy : vWp.xy, ux = ax_ == 0 ? gx.zy : gx.xy, uy = ax_ == 0 ? gy.zy : gy.xy, sl = (ax_ == 0 ? V.zy / max(abs(V.x), 0.45) : V.xy / max(abs(V.z), 0.45));
              a1 += w_ * textureGrad(tIce, u_ * 0.115, ux * 0.115, uy * 0.115).xyz; an += w_ * (textureGrad(tIceN, u_ * 0.115, ux * 0.115, uy * 0.115).xyz * 0.6 + textureGrad(tIceN, u_.yx * 0.43, ux.yx * 0.43, uy.yx * 0.43).xyz * 0.4);
              softW += w_ * textureGrad(tIce, u_ * 0.115, ux * 0.92, uy * 0.92).x;
              // calm, clear ice here, a shattered patch there; and a few long cracks that run through the whole wall
              busy_ += w_ * textureGrad(tSnow, u_ * 0.027 + 0.4, ux * 0.21, uy * 0.21).z; bigW += w_ * clamp((textureGrad(tIce, u_ * 0.029 + 0.53, ux * 0.029, uy * 0.029).x - textureGrad(tIce, u_ * 0.029 + 0.53, ux * 0.23, uy * 0.23).x) * 3.4 - 0.22, 0.0, 1.0);
              #if DETAIL > 0
              fineW += w_ * clamp((textureGrad(tIce, u_.yx * 0.41 + 0.4, ux.yx * 0.41, uy.yx * 0.41).x - textureGrad(tIce, u_.yx * 0.41 + 0.4, ux.yx * 3.3, uy.yx * 3.3).x) * 2.4 - 0.16, 0.0, 1.0);
              #endif
              ap += w_ * textureGrad(tIce, (u_ - sl * 0.30) * 0.052 + 0.31, ux * 0.052, uy * 0.052).xyz; a2 += w_ * textureGrad(tIce, (u_ - sl * 0.8) * 0.027 + 0.7, ux * 0.027, uy * 0.027).x;
              // old snow, year upon year: bands of light and dark ice that run level through the whole wall
              as_ += w_ * (textureGrad(tSnow, u_ * vec2(0.006, 0.085) + 0.17, ux * vec2(0.006, 0.085), uy * vec2(0.006, 0.085)).z * 0.65 + textureGrad(tSnow, u_ * vec2(0.021, 0.31), ux * vec2(0.021, 0.31), uy * vec2(0.021, 0.31)).z * 0.35);
              al_ += w_ * (textureGrad(tSnow, u_ * 0.17, ux * 0.17, uy * 0.17).z * 0.6 + textureGrad(tSnow, u_ * 0.62, ux * 0.62, uy * 0.62).z * 0.4); }
            i1 = mix(i1, a1, sd); in1 = mix(in1, an, sd); dp = mix(dp, ap, sd); dp2 = mix(dp2, a2, sd); strata = as_; ledge_ = al_;
          }
          #endif
          float frost = smoothstep(0.60, 0.86, macro * 0.65 + sA.z * 0.45), edge = smoothstep(0.12, 0.62, iceW + (h - 0.5) * 0.55); frost = max(frost, 1.0 - edge);
          #if !(defined(INSIDE) && !defined(ROAD))
          // on a wall snow stays only on what looks up a little, in small sharp-edged patches
          frost = mix(frost, max(smoothstep(0.62, 0.74, ledge_ + (N.y - 0.55) * 0.9) * 0.9, 1.0 - edge), sd);
          #endif
          #if defined(INSIDE) && !defined(ROAD)
          frost *= 0.3;                                    // inside the glacier the walls are clear
          #endif
          #if defined(INSIDE) && !defined(ROAD)
          #define SOFT_
          #else
          #define SOFT_ soft_ = mix(soft_, softW, sd);
          #endif
          float plate = smoothstep(0.10, 0.80, dp.y), soft_ = texture2D(tIce, q, 3.0).x; SOFT_ float crack1 = clamp((i1.x - soft_) * 2.6 - 0.12, 0.0, 1.0) * (0.35 + 0.65 * near) + 0.30 * smoothstep(0.45, 0.95, i1.x), crack2 = smoothstep(0.55, 0.95, dp.x);
          #if !(defined(INSIDE) && !defined(ROAD))
          float shat_ = smoothstep(0.50, 0.64, busy_); crack1 *= mix(1.0, 0.10 + 0.90 * shat_, sd); fineW *= shat_;
          #endif
          plate = mix(0.42, plate, mix(0.35, 0.10, sd) + mix(0.65, 0.90, sd) * near); vec3 ic = mix(cIceD * 0.50, mix(cIceD, cIceL, 0.40), plate * 0.75 + dp2 * 0.35);           // dark and light plates
          ic += vec3(0.10, 0.34, 0.44) * crack2 * 0.8 + cIceL * smoothstep(0.35, 0.9, dp2) * 0.10;
          ic = mix(ic, vec3(0.78, 0.92, 1.0), crack1 * mix(0.45, 0.85, mid) * mix(1.0, smoothstep(75.0, 14.0, dist) * 0.8 + 0.12, sd));                          // white, sharp cracks on top
          #if !(defined(INSIDE) && !defined(ROAD))
          { float band = smoothstep(0.36, 0.62, strata); ic = mix(ic, mix(cIceD * 0.42, mix(cIceD, cIceL, 0.62), band) + vec3(0.02, 0.10, 0.14) * crack2, sd * 0.62); ic *= 1.0 - 0.16 * sd; ic = mix(ic, vec3(0.70, 0.88, 1.0), fineW * sd * near * 0.55); ic = mix(ic, vec3(0.80, 0.94, 1.0), bigW * sd * 0.80); }
          #endif
          #ifdef ROAD
          { // skate scratches and wind-blown snow lie along the road
            vec3 st = texture2D(tGroomed, vRoad.yx * vec2(0.075, 0.014) + 0.13).xyz; frost = clamp(frost * 0.45 + smoothstep(0.74, 1.0, st.z * 0.62 + sA.z * 0.45) * 0.35 * (1.0 - sd) + smoothstep(0.82, 1.04, abs(vRoad.z)) * 0.6 * (1.0 - sd), 0.0, 1.0); }
          #endif
          float fr = clamp(frost * 0.62, 0.0, 1.0), deep = plate;
          #if defined(ROAD) && !defined(INSIDE)
          if (!hang) { // glacier ice under the runners is frozen snow, not water: pale and milky, crossed by long white cracks, scoured dull by the wind, with drifts of snow lying on it
            float flat_ = 1.0 - sd, big_ = texture2D(tSnow, vRoad.yx * vec2(0.021, 0.0062) + 0.41).z, fea_ = texture2D(tSnow, vRoad.yx * vec2(0.34, 0.045) + 0.07).z;
            vec3 pale = mix(vec3(0.19, 0.44, 0.60), vec3(0.50, 0.74, 0.84), plate * 0.55 + dp2 * 0.45); ic = mix(ic, mix(pale, vec3(0.86, 0.95, 1.0), crack1 * 0.8), 0.72 * flat_);
            float long_ = texture2D(tIce, vRoad.yx * vec2(0.031, 0.019) + 0.63).x, thin_ = texture2D(tIce, vRoad.yx * vec2(0.031, 0.019) + 0.63, 3.5).x; ic = mix(ic, vec3(0.90, 0.97, 1.0), clamp((long_ - thin_) * 3.2 - 0.10, 0.0, 1.0) * 0.85 * flat_);
            float dull_ = smoothstep(0.42, 0.66, big_ * 0.6 + macro * 0.4); fr = max(fr, dull_ * 0.34 * flat_);
            float drift_ = smoothstep(0.553, 0.640, big_ * 0.50 + fea_ * 0.32 + h * 0.18 + 0.05 * smoothstep(0.5, 1.0, abs(vRoad.z))); fr = max(fr, drift_ * 0.92 * flat_); deep *= 1.0 - 0.7 * flat_; }
          #endif
          #ifdef ROAD
          // snow gathers where the road ends: a white lip between the pale road and the dark wall
          if (!hang) { float lip = toEdge + (macro - 0.5) * 2.0 + (sA.z - 0.5) * 1.1; fr = max(fr, (1.0 - smoothstep(0.42, 0.62, lip)) * (1.0 - sd) * step(0.3, abs(vRoad.z))); }
          #endif
          if (hang) { // frozen water: columns beside columns, thick and thin ones, clear and deep blue between them, milky on their ridges
            float y_ = vWp.y, x_ = p.x - (col_ - 0.5) * 1.4; x_ += (textureLod(tSnow, vec2(x_ * 0.03, y_ * 0.022), 5.0).z - 0.5) * 0.8; float   // a soft picture bends the columns: a sharp one tore them into steps
               fine_ = 0.25 * (1.0 - smoothstep(0.02, 0.16, fwidth(p.x)));   // the columns wander a little, the thin ones go before they turn into dots
            vec2 rid2 = vec2(0.0); for (int e_ = 0; e_ < 2; e_++) { float xe_ = x_ + float(e_) * 0.09; rid2[e_] = (texture2D(tSnow, vec2(xe_ * 0.075 + 0.2, y_ * 0.009)).z * 0.30 + texture2D(tSnow, vec2(xe_ * 0.29 + 0.6, y_ * 0.035)).z * 0.45 + (texture2D(tSnow, vec2(xe_ * 0.8, y_ * 0.11)).z - 0.5) * fine_ + 0.125 - 0.5) * 1.9 + 0.5; }
            // measured to the side of every point, not from pixel to pixel: that used to show as rows of dots
            float rid = rid2.x; vec3 along_ = normalize(cross(vec3(0.0, 1.0, 0.0), N) + 1e-4); vec3 gX_ = dFdx(vWp), gY_ = dFdy(vWp); float sx_ = dot(gX_, along_) * dFdx(p.x) + dot(gY_, along_) * dFdy(p.x) < 0.0 ? -1.0 : 1.0; N = normalize(N - along_ * sx_ * (rid2.y - rid2.x) / 0.09 * 0.16 * (1.0 - smoothstep(30.0, 90.0, dist)));
            frost = 0.0; crack1 = 0.0; fr = smoothstep(0.62, 0.95, rid) * 0.62; ic = mix(cIceD * 0.38, mix(cIceD, cIceL, 0.75), smoothstep(0.18, 0.72, rid)); in1.xy = mix(vec2(0.5), in1.xy, 0.35);
            #ifdef ROAD
            if (vRoad.z > 20.0 && vRoad.z < 55.0) { // the canyon: the fall came down in tiers, each one white on its shoulder and running out in teeth over the shade of the next
              float run_ = (y_ + textureLod(tSnow, vec2(x_ * 0.018, 0.3), 3.0).z * 9.0 + (rid - 0.5) * 2.2) / 8.5, tier_ = fract(run_), end_ = smoothstep(1.0, 1.0 - clamp(fwidth(run_) * 2.0, 0.02, 0.2), tier_); fr = clamp(fr * 0.6 + smoothstep(0.78, 0.95, tier_) * end_ * 0.70, 0.0, 0.85); ic *= mix(0.45, mix(0.45, 1.12, smoothstep(0.02, 0.42, tier_)), end_); }
            #endif
            #ifdef ROAD
            if (vRoad.z > 55.0) { float out_ = clamp((vRoad.z - 60.0) / 20.0, 0.0, 1.0); ic = mix(cIceD * 0.10, ic * 1.15, smoothstep(0.0, 0.45, out_)); fr = clamp(fr * smoothstep(0.1, 0.5, out_) + smoothstep(0.55, 0.95, out_) * 0.35, 0.0, 0.8); }   // dark deep down between the columns, milky where they stand out
            #endif
          }
          ic = mix(ic, cSnow * 0.9, fr);
          #if defined(INSIDE) && !defined(ROAD)
          fr *= 0.55; vec3 in2 = texture2D(tIceN, mat2(0.6, -0.8, 0.8, 0.6) * p * 0.37).xyz; in1.xy = in1.xy * 1.9 - 0.45 + (in2.xy - 0.5) * 1.5;   // clear, wavy ice: melt water has carved shallow cups into it
          #endif
          vec3 inr = bend(N, (in1.xy - 0.5) * 0.6 + (sC.xy - 0.5) * 0.2 + (sA.xy - 0.5) * 0.9 * fr);
          float k = iceW * mix(1.0, edge, 0.7);
          alb = mix(alb, ic, k); nrm = normalize(mix(nrm, inr, k)); rough = mix(rough, mix(0.07 + 0.25 * crack1, 0.55, fr), k); snowy *= 1.0 - k * (1.0 - fr); gIce = k * (1.0 - fr);
          gGlow += cIceL * vec3(0.06, 0.20, 0.28) * gIce * (0.10 + 0.9 * deep);
        }
        #if defined(ROAD) && !defined(INSIDE)
        // crevasses: light shines through the ice at the rim and is lost further down
        float pit_ = max(0.0, -vRoad.x); if (pit_ > 0.01) { float q_ = smoothstep(-0.4, 4.6, pit_); alb = mix(alb * vec3(0.55, 0.85, 1.0), vec3(0.002, 0.012, 0.045), q_); gGlow = mix(gGlow + vec3(0.01, 0.20, 0.34) * exp(-pit_ * 1.1), vec3(0.0, 0.008, 0.03), q_); rough = mix(rough, 1.0, q_); snowy *= 1.0 - q_; }
        #endif
        // light that enters the snow and comes out bluish around the terminator, and glitter in the sun
        float ndl = dot(nrm, uSunDir);
        gGlow += uSunCol * vec3(0.50, 0.70, 1.0) * uSss * snowy * smoothstep(-0.55, 0.25, ndl) * (1.0 - smoothstep(0.1, 0.8, ndl)) * alb;
        #if DETAIL > 0
        if (near > 0.01 && ndl > 0.0) {
          vec3 rv = texture2D(tGlint, p * 1.15 + V.xz * 0.02).xyz * 2.0 - 1.0; vec3 H = normalize(uSunDir + V);
          float g = smoothstep(0.9935, 0.9998, dot(normalize(rv + nrm * 0.6), H)); gGlint = g * uSparkle * near * snowy;
        }
        #endif
        #ifdef INSIDE
        // tunnels: hardly any sky light, the ice glows from within, hollows are darker than ridges
        float iceCave = step(uInside.r * 1.5, uInside.b); alb *= mix(vec3(1.0), mix(vec3(0.76, 0.92, 1.10), vec3(0.70, 1.0, 1.36), iceCave), snowy);   // snow lit through ice is bluish
        alb *= mix(vec3(1.0), vec3(0.58, 0.70, 0.86) * 0.95, (1.0 - snowy) * step(uInside.g, uInside.r * 1.5));   // grey rock in the mine, so that the wood stands out
        gAo = uInside.w * (0.55 + 0.9 * h); gGlow = uInside.rgb * mix(mix(0.25, 0.75, iceCave * snowy), 1.0, gIce) * (0.35 + 1.3 * h * h) + gGlow * 0.4;
        #ifndef ROAD
        { // deep blue ice above, so that the pale floor shows the way
          float cave_ = step(uInside.r * 1.5, uInside.b), up_ = 1.0 - vW.w * 0.45;
          alb *= mix(vec3(1.0), vec3(0.34, 0.56, 0.86), cave_ * up_); gGlow *= mix(1.0, 0.62, cave_ * up_);
        }
        #endif
        gGlow += (alb + vec3(0.04)) * vLit * mix(vec3(1.0), vec3(0.86, 1.0, 1.35), iceCave * snowy) * (0.45 + 1.0 * h);
        { // where wall and floor meet it is darker
          #ifdef ROAD
          float ao_ = 1.0 - 0.62 * smoothstep(0.90, 1.12, abs(vRoad.z));
          #else
          float ao_ = 1.0 - 0.62 * vW.w;
          #endif
          gAo *= ao_; gGlow *= ao_;
        }
        #endif
        #ifdef ROAD
        #ifdef INSIDE
        dye *= step(uInside.r, uInside.b) * 1.2;                    // in the ice cave it shows where the road ends, in the mine there is no snow to spray
        #endif
        alb = mix(alb, vec3(0.035, 0.17, 0.62), dye * 0.8 * snowy + dye * 0.8 * gIce); gGlow *= 1.0 - dye * 0.8;
        #endif
        gMirror = gIce * smoothstep(0.86, 0.95, N.y) * (1.0 - smoothstep(60.0, 110.0, dist));
        #ifdef INSIDE
        gMirror *= 0.35;                                                                         // the cave floor is uneven: only a hint of a reflection
        #endif
        diffuseColor.rgb = alb; gN = nrm; gRough = rough; gSnowW = snowy;
      }`)
      // no sun inside the mountain, whatever the shadow map says
      .replace('#include <lights_fragment_begin>', inside ? THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_DIR_LIGHTS > 0 )', '#if ( NUM_DIR_LIGHTS > 99 )') : '#include <lights_fragment_begin>')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directSpecular += reflectedLight.directDiffuse * gGlint;                 // only where the sun really gets to
      #ifdef INSIDE
      reflectedLight.indirectDiffuse *= gAo; reflectedLight.indirectSpecular *= gAo * 1.5;
      #endif`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += gGlow;')
      // smooth ice leaves a mark in the alpha channel: the last pass mirrors the scene there
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = 1.0 - gMirror;');
  };
  m.customProgramCacheKey = () => `ground${road ? 'R' : ''}${detail}${inside ? 'I' : ''}`;
  return m;
}

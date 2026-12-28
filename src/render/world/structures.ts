// Tunnels, bridge, ski lift, rails, lake holes, the cracked ice wall and falling slabs: everything built along the side routes.
import * as THREE from 'three';
import { nearFade } from '../nearFade';
import { Rng, clamp, clamp01, lerp, noise2, smooth, smoothstep } from '../../sim/math';
import type { Race } from '../../sim/race';
import type { Route, Track } from '../../sim/track';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { propMaterial, type PropField, type PropItem, type PropLibrary } from '../props/PropLibrary';
import { covered, type Terrain } from './terrain';
import { FRAME_STEP, mineLining } from './lining';
import { tunnelMesh, bakeGlows, ceilingAt, tunnelRib, type Glow } from './meshes';

const P = (r: Route, s: number, d: number, dy = 0): THREE.Vector3 => { const cx = r.at(r.x, s), cz = r.at(r.z, s), fx = r.at(r.fx, s), fz = r.at(r.fz, s); return new THREE.Vector3(cx - fz * d, r.at(r.y, s) + dy, cz + fx * d); };

interface Fall { o: THREE.Object3D; delay: number; y: number; rx: number; rz: number; vy: number; base: THREE.Vector3; rot: THREE.Euler }
export interface StructureMaterials { land: THREE.Material; cave: THREE.Material; mine: THREE.Material }

/** Metres of tunnel around a point, for light and sound. */
export interface InsideInfo { kind: 'cave' | 'mine' | null; amount: number }

/** Wind-packed snow broken out of a slope: layers in the edge, crumbs and pits, drawn in the space of the block so nothing swims while it falls. */
function packedSnow(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }); m.name = 'packed-snow';
  // while see-through, the picture's alpha stays above 1: below 1 it would mean "mirror" to the final pass
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; m.blendSrcAlpha = m.blendDstAlpha = THREE.OneFactor;
  m.onBeforeCompile = q => {
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOb = position;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vOb;
      float h31(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float relief(out float cut) {
        vec3 fl = normalize(cross(dFdx(vOb), dFdy(vOb))); float edge = 1.0 - smoothstep(0.45, 0.85, abs(fl.y));
        float y = vOb.y * 3.1 + 1.3 * n3(vOb * 0.55) + 0.35 * n3(vOb * 2.1), l = fract(y), k = floor(y), ph = h31(vec3(k, 3.0, 7.0));
        cut = edge * smoothstep(0.20, 0.0, min(l, 1.0 - l) + 0.10 * n3(vOb * 6.0)) * (0.35 + 0.65 * ph);
        float blocks = n3(vec3(vOb.x * 1.7 + k * 3.1, k, vOb.z * 1.7)); 
        return 0.55 * n3(vOb * 2.3) + 0.28 * n3(vOb * 5.7) + 0.16 * n3(vOb * 14.0) + edge * 0.45 * smoothstep(0.42, 0.58, blocks) - cut * 0.9;
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cut_ = 0.0, hh_ = relief(cut_); diffuseColor.rgb *= mix(vec3(0.62, 0.74, 0.91), vec3(1.06), smoothstep(0.10, 0.62, hh_)) * mix(vec3(1.0), vec3(0.40, 0.52, 0.72), cut_);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); normal = normalize(normal - clamp((dFdx(hh_) * r1 + dFdy(hh_) * r2) * sign(det) / (abs(det) + 1e-6) * 0.34, -0.75, 0.75)); }`);
  };
  return m;
}

export class Structures {
  readonly group = new THREE.Group();
  readonly items: PropItem[] = [];
  /** glowing things that may deserve a light: position + colour */
  private lamps: THREE.Mesh | null = null; private readonly lampTime = { value: 0 };
  readonly glows: Glow[] = []; readonly lit: THREE.Mesh[] = [];
  private packed?: THREE.MeshStandardMaterial; private falls: Fall[] = []; private walls: THREE.Mesh[] = []; private bridgeT = -1;
  private holes: { m: THREE.Mesh; t: number }[] = []; private slabs: { o: THREE.Object3D; id: string; x: number; y: number; z: number; r: number; from: THREE.Vector3; lean: number; yaw: number }[] = [];
  /** places where nothing else may stand */
  readonly keep: { x: number; z: number; r: number }[] = []; private icicles: THREE.Object3D[] = [];
  private groomers: { near: THREE.Object3D; far: THREE.Object3D }[] = [];
  private readonly own: THREE.BufferGeometry[] = []; private readonly ownMat: THREE.Material[] = [];
  readonly tunnels: { r: Route; a: number; b: number; kind: 'cave' | 'mine' }[] = [];

  constructor(readonly track: Track, private readonly terrain: Terrain, private readonly lib: PropLibrary, mats: StructureMaterials) {
    const g = this.group, rng = new Rng(track.def.seed * 31 + 9); g.name = 'structures';
    const put = (name: string, p: THREE.Vector3, yaw: number, scale = 1, tilt = 0): void => { if (lib.has(name)) this.items.push({ name, x: p.x, y: p.y, z: p.z, yaw, scale, tilt }); };
    for (const r of track.routes) {
      const look = r.side?.look, c = covered(r); if (!look) continue;
      if ((look === 'cave' || look === 'mine') && c) {
        const [a, b] = c; this.tunnels.push({ r, a, b, kind: look });
        const m = tunnelMesh(r, a, b, look === 'cave' ? mats.cave : mats.mine, look); this.own.push(m.geometry); g.add(m); this.lit.push(m);
        for (const [s, dir] of [[a, -1], [b, 1]] as const) {
          const yaw = r.at(r.yaw, s) + (dir < 0 ? Math.PI : 0);
          if (look === 'mine') put('mine_entrance', P(r, s + dir * 0.5, 0, 0), yaw, 1.12);
          else {
            const arch = this.portal(r, s, dir, mats.land, tunnelRib(r, s - dir * 3, a, b, true)); g.add(arch);
            for (const sd of [-1, 1]) { put('ice_spire_a', P(r, s + dir * 2, sd * (r.at(r.hw, s) + 4.2), -0.6), rng.range(0, 6), 1.15); put('ice_boulder', P(r, s + dir * 4, sd * (r.at(r.hw, s) + 2.9), -0.4), rng.range(0, 6), 0.8); put('cave_crystal_a', P(r, s + dir * 3.2, sd * (r.at(r.hw, s) + 1.9), -0.2), rng.range(0, 6), 1.1); }
          }
        }
        const up = (s: number, d: number): number => ceilingAt(r, s, d, a, b, look === 'cave');
        if (look === 'cave') {
          for (let s = a + 4; s < b - 3; s += 9) { const sd = rng.sign(), hw = r.at(r.hw, s); const sc = rng.range(0.6, 1.25), big = rng.chance(0.5), d = hw + 1.0 + (big ? 0.55 * sc : 0), floor = (q: number, w: number): number => track.profile(r, q, sd * w); put(big ? 'cave_crystal_b' : 'cave_crystal_a', P(r, s, sd * d, floor(s, d) - 0.34 * sc), rng.range(0, 6), sc * 1.08, 0);
            // broken ice frozen fast around the foot, so that they grow out of the ground
            for (let k = 0, n = big ? 3 : 2; k < n; k++) { const q = s - 0.75 + 1.5 * k / (n - 1) + rng.range(-0.15, 0.15), w = d - (big ? 0.75 : 0.45) * sc + rng.range(-0.15, 0.2), z = rng.range(0.17, 0.30) * (big ? 1.25 : 1); put('ice_boulder', P(r, q, sd * w, floor(q, w) - 0.45 * z), rng.range(0, 6), z); }
            this.glows.push({ p: P(r, s, sd * hw, 1.2), r: 0.06, g: 0.62, b: 1.15 }); }
          // icicles in groups, rooted in the ceiling
          for (let s = a + 6; s < b - 4; s += rng.range(4, 9)) for (let k = 1 + rng.int(3); k > 0; k--) { const hw = r.at(r.hw, s), q = s + rng.range(-1.2, 1.2), d = rng.range(-1, 1) * hw * 0.8, big = rng.chance(0.5), sc = rng.range(0.4, big ? 0.7 : 0.95), w = (big ? 2.0 : 1.4) * sc; let h = 99; for (const e of [-w, -w / 2, 0, w / 2, w]) for (const f of [-0.25, 0.25]) h = Math.min(h, up(q + e, d + f)); put(big ? 'icicles_b' : 'icicles_a', P(r, q, d, h + 0.3 * sc), r.at(r.yaw, q) + Math.PI / 2 + rng.range(-0.08, 0.08), sc); }   // the cluster runs along the tunnel, where the ceiling is level
          // a fringe of icicles hides the edge of both mouths
          for (const s of [a + 0.4, b - 0.4]) for (let d = -r.at(r.hw, s) * 0.95; d <= r.at(r.hw, s) * 0.95; d += rng.range(1.1, 1.7)) { const h = Math.min(up(s, d - 0.6), up(s, d + 0.6)); if (h > 2.6) put(rng.chance(0.5) ? 'icicles_a' : 'icicles_b', P(r, s, d, h + 0.18), r.at(r.yaw, s) + (rng.chance(0.5) ? 0 : Math.PI) + rng.range(-0.3, 0.3), rng.range(0.3, 0.62)); }
          // lanterns on the outside of the bends, so that the way ahead can be read from afar
          for (let s = a + 10, k = 0; s < b - 4; s += 19, k++) { const bend = r.at(r.k, s), side = Math.abs(bend) > 0.006 ? Math.sign(bend) : k % 2 ? 1 : -1, hw = r.at(r.hw, s), d = -side * hw * (up(s, -side * hw * 0.72) < 4.2 ? 0.5 : 0.72), p = P(r, s, d, up(s, d) + 0.05); put('mine_lamp', p, 0, 1.15); this.glows.push({ p: p.clone().setY(p.y - 1.1), r: 4.6, g: 2.5, b: 1.05 }); }
        } else {
          if (lib.has('mine_frame')) for (const m of mineLining(r, a, b, lib, track.def.seed + 5)) { this.own.push(m.geometry); g.add(m); this.lit.push(m); }
          // a lamp on every third frame, hung from its beam; dark stretches in between
          for (let s = a + 4 + FRAME_STEP, k = 0; s < b - 3; s += FRAME_STEP * 3, k++) { const d = k % 2 ? 1.1 : -1.1, p = P(r, s, d, 4.95 * Math.max(1, (r.at(r.hw, s) * 2 + 0.6) / 7)); put('mine_lamp', p, 0, 1.1); this.glows.push({ p: p.clone().setY(p.y - 1), r: 7.6, g: 4.7, b: 2.3, tight: 0.022 }); }
          for (let s = a + 12; s < b; s += 31) { const sd = rng.sign(); put(rng.chance(0.5) ? 'barrel_dry' : 'crate_dry', P(r, s, sd * (r.at(r.hw, s) + 0.45), 0), rng.range(0, 6), 0.85); }
        }
      }
      if (r.side?.rail) {
        const [a, b] = r.side.rail, gap = r.gaps.find(q => q.kind === 'mine');
        for (let s = a + 1; s < b; s += 2.94) { if (gap && s > gap.s0 - 1.5 && s < gap.s1 + 1.5) continue; const p = P(r, s, 0), ramp = r.ramps.find(q => s > q.s0 && s < q.s1); let dy = -0.06, tilt = -Math.atan(r.at(r.grade, s)); if (ramp) { const t = (s - ramp.s0) / (ramp.s1 - ramp.s0); dy += ramp.height * (0.35 * t + 0.65 * t * t); tilt -= Math.atan(ramp.height * (0.35 + 1.3 * t) / (ramp.s1 - ramp.s0)); } p.y += dy; put('rail_segment', p, r.at(r.yaw, s), 1, tilt); }
        { const p = P(r, a - 8, r.at(r.hw, a - 8) + 1.7); p.y = terrain.height(p.x, p.z) - 0.05; put('minecart', p, r.at(r.yaw, a) + 0.5, 1); }
      }
      if (look === 'bridge' && c) {
        const gap = r.gaps[0], place = (s: number, falls: number): void => {
          const p = P(r, s, 0, 0.03), yaw = r.at(r.yaw, s), tilt = -Math.atan(r.at(r.grade, s)); const rp = r.ramps[0]; let t2 = tilt; if (rp && s > rp.s0 && s < rp.s1) { const t = (s - rp.s0) / (rp.s1 - rp.s0); p.y += rp.height * (0.35 * t + 0.65 * t * t); t2 -= Math.atan(rp.height * (0.35 + 1.3 * t) / (rp.s1 - rp.s0)); }
          if (falls < 0) { put('bridge_plank_section', p, yaw, 1, t2); return; }
          if (!lib.has('bridge_plank_section')) return; const o = lib.make('bridge_plank_section', 1); o.position.copy(p); o.rotation.set(t2, yaw, 0, 'YXZ'); g.add(o); this.falls.push({ o, delay: falls, y: p.y, rx: rng.range(-1, 1), rz: rng.range(-1, 1), vy: 0, base: p, rot: o.rotation.clone() });
        };
        for (let s = c[0] - 1.5; s < gap.s0 - 1.4; s += 3) place(s, s > gap.s0 - 17 ? (gap.s0 - s) * 0.02 : -1);
        for (let s = gap.s1 + 1.6; s < c[1] + 2; s += 3) place(s, s < gap.s1 + 13 ? (s - gap.s1) * 0.02 : -1);
        put('bridge_broken_end', P(r, gap.s1 + 0.6, 0, 0.03), r.at(r.yaw, gap.s1) + Math.PI, 1);
        // posts under the deck so that it does not float
        for (let s = c[0] + 6; s < c[1]; s += 12) if (s < gap.s0 - 18 || s > gap.s1 + 14) for (const sd of [-3.2, 3.2]) { const p = P(r, s, sd), y = terrain.height(p.x, p.z), h = p.y - y; if (h > 1) this.posts.push({ x: p.x, y: y - 1, z: p.z, h: h + 0.6 }); }
      }
      if (look === 'cable') this.lift(r, rng, put);
      // the wall follows the edge of the main road, exactly where it also stops the sleds; nothing of it is left in the way once it is blown open
      if (look === 'icewall') for (const [s0, s1] of [[r.forkS0 + 22, r.forkS1 + 13], [r.mergeS0 - 11, r.mergeS1 - 12]] as const) { const w = this.iceWall(track.main, s0, s1, mats.land); this.walls.push(w); g.add(w);
        const m = track.main; let k = 0; for (const [s, dir] of [[s0, -1], [s1, 1]] as const) for (const [n, along, out, sc] of [['ice_spire_a', 1.5, 3.4, 1.25], ['ice_spire_b', 4.2, 4.6, 0.95], ['ice_boulder', 3.0, 2.2, 1.1], ['ice_spire_b', 7.0, 3.6, 0.7]] as const) {
          for (let o = out; o < out + 6; o += 0.8) { const q = s + dir * along, p = P(m, q, m.at(m.hw, q) + o); p.y = terrain.height(p.x, p.z) - 0.45; const w = lib.bounds(n).radius * sc; if (terrain.near.out < w * 0.75 || [0, 1.57, 3.14, 4.71].some(e => Math.abs(terrain.height(p.x + Math.cos(e) * w, p.z + Math.sin(e) * w) - p.y - 0.45) > w * 0.75)) continue; put(n, p, r.at(r.yaw, 0) + ++k * 1.7, sc); break; } }
      }
      if (look === 'lake') for (const q of r.gaps) { const m = this.lakeHole(r, (q.s0 + q.s1) / 2, ((q.d0 ?? -3) + (q.d1 ?? 3)) / 2, (q.s1 - q.s0) / 2 + 1, ((q.d1 ?? 3) - (q.d0 ?? -3)) / 2 + 0.8); m.visible = false; g.add(m); this.holes.push({ m, t: -1 }); }
    }
    if (this.posts.length) {
      const geo = new THREE.CylinderGeometry(0.2, 0.26, 1, 9, 1); geo.translate(0, 0.5, 0); this.own.push(geo); const mat = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.92 }); this.ownMat.push(mat);
      const im = new THREE.InstancedMesh(geo, mat, this.posts.length), M = new THREE.Matrix4(); this.posts.forEach((q, i) => im.setMatrixAt(i, M.makeScale(1, q.h, 1).setPosition(q.x, q.y, q.z))); im.castShadow = true; im.computeBoundingSphere(); g.add(im);
    }
    // falling slabs and icicles of the event list
    for (const e of track.def.events) {
      const r = track.route(e.route), p = P(r, e.s, e.d ?? 0), y = track.ground(r, p.x, p.z, { s: e.s, d: e.d ?? 0 }); if (y !== -Infinity) p.y = y;
      // a cornice on the rim above the road: everybody can see it hang there, until it breaks off
      if (e.kind === 'slab') {
        const o = this.slab(e.r ?? 3, e.s), side = Math.sign(e.d ?? 1), hw = r.at(r.hw, e.s), rim = (out: number): THREE.Vector3 => { const q = P(r, e.s, side * (hw + out)); q.y = this.terrain.height(q.x, q.z); return q; };
        let out = 0; for (let k = 3; k <= 13 && !out; k += 0.5) if (rim(k).y > p.y + 7.2) out = k + 0.8;
        const from = rim(out || 7.2); let lean = 0.26; if (out) from.y -= 0.55;
        if (!out && lib.has('rock_e')) { const b = lib.bounds('rock_e'), k = 7.4 / b.height; put('rock_e', from.clone().setY(from.y - 0.9), r.at(r.yaw, e.s) + 0.3, k); put('rock_d', P(r, e.s - 6.5, side * (hw + 6.4)).setY(rim(6.4).y - 0.6), 1.9, k * 0.62); put('rock_d', P(r, e.s + 6.8, side * (hw + 8)).setY(rim(8).y - 0.6), 4.1, k * 0.72); this.keep.push({ x: from.x, z: from.z, r: 11 }); from.y += b.height * k - 3.0; lean = 0.10; }
        g.add(o); this.slabs.push({ o, id: e.id, x: p.x, y: p.y, z: p.z, r: e.r ?? 3, from, lean, yaw: r.at(r.yaw, e.s) - side * Math.PI / 2 }); this.keep.push({ x: from.x, z: from.z, r: 5 });
      }
      if (e.kind === 'groomer' && lib.has('groomer')) { const near = lib.make('groomer', 0), far = lib.make('groomer', 1); g.add(near, far); this.groomers.push({ near, far }); }
      if (e.kind === 'icicles') { const o = lib.has('icicles_b') ? lib.make('icicles_b', 1) : new THREE.Group(); const top = this.hang(e.route, e.s, e.d); o.position.set(p.x, p.y + top, p.z); o.userData.top = top; o.scale.setScalar(0.95); g.add(o); this.icicles.push(o); }
    }
    this.buildDeck(); for (const m of this.lit) bakeGlows(m.geometry, this.glows); this.lampLight();
  }
  /** Where an icicle of the event list hangs: at the real ceiling. */
  private hang(id: string, s: number, d = 0): number { const t = this.tunnels.find(q => (q.r.side?.id ?? 'main') === id); return t ? Math.min(ceilingAt(t.r, s, d - 0.7, t.a, t.b, t.kind === 'cave'), ceilingAt(t.r, s, d, t.a, t.b, t.kind === 'cave'), ceilingAt(t.r, s, d + 0.7, t.a, t.b, t.kind === 'cave')) + 0.1 : 5.4; }
  private readonly posts: { x: number; y: number; z: number; h: number }[] = [];
  private geo(pos: number[], w: number[] | null, idx: number[]): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (w) g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 4)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); this.own.push(g); return g; }

  /** Thick icy rim around a cave mouth. */
  private portal(r: Route, s: number, dir: number, mat: THREE.Material, rib: Float32Array): THREE.Mesh {
    const N = 26, M = 7, B = 5, T = 4, IN = 3, R = rib.length / 2 - 1, pos: number[] = [], w: number[] = [], idx: number[] = [], hw = r.at(r.hw, s), o = P(r, s, 0), fx = r.at(r.fx, s) * dir, fz = r.at(r.fz, s) * dir, rx = -r.at(r.fz, s), rz = r.at(r.fx, s);
    for (let i = 0; i <= N; i++) for (let j1 = 0; j1 <= M + B + T; j1++) {
      const j0 = Math.max(0, j1 - T), j = Math.min(j0, M), back = (j0 - j) / B, t = i / N * Math.PI, c = -Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 0.72), sn = Math.pow(Math.sin(t), 0.8), k = j / M;
      const grow = 1.0 + k * (4.6 + noise2(i * 0.5, s, 3) * 1.6), W = hw + 0.7 + grow, H = 5.7 + grow * 1.05, out = Math.sin(Math.min(1, k * 1.25) * Math.PI) * 2.1 + 0.4 - k * 2.4 + noise2(i * 0.6 + s, j * 0.7, 4) * 0.5;
      // behind the arch the snow runs down onto the hill, so the mouth is a mound from every side
      const d = c * W * (1 + 0.22 * back), q = out - back * 13, sx = o.x + rx * d + fx * q, sz = o.z + rz * d + fz * q; let x = sx, z = sz, y = o.y + sn * H - 0.8; if (back > 0) y = lerp(y, Math.min(y, this.terrain.height(x, z) - 0.7), smooth(back)) + (back < 1 ? noise2(i * 0.7, j0, 9) * 0.35 : 0);
      // the throat: from the wide mouth down to the first ribs of the tunnel, so that no sky shows between them
      if (j1 < T) { const e = 1 - j1 / T, u = i / N * R, a = Math.min(R - 1, Math.floor(u)), v = u - a, rd = lerp(rib[a * 2], rib[a * 2 + 2], v) * 1.02, rh = lerp(rib[a * 2 + 1], rib[a * 2 + 3], v) + 0.06, S = s - dir * IN, p = P(r, S, rd), lump = noise2(i * 0.6, j1 * 0.9 + s, 14) * 0.35 * Math.sin(e * Math.PI);
        x = lerp(x, p.x, e); z = lerp(z, p.z, e); y = lerp(y, r.at(r.y, S) + rh, smooth(e)) + lump; }
      pos.push(x, y, z); w.push(0.92 * (1 - k * 0.5), 0, 0.3, 0);
    }
    const n = M + B + T + 1; for (let i = 0; i < N; i++) for (let j = 0; j < M + B + T; j++) { const q = i * n + j; if (dir < 0) idx.push(q, q + 1, q + n, q + 1, q + n + 1, q + n); else idx.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); }
    let g = this.geo(pos, w, idx); const N2 = g.getAttribute('normal'); let f = 0; for (let i = 0; i < N2.count; i++) f += N2.getX(i) * fx + N2.getZ(i) * fz; if (f < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; } g = this.geo(pos, w, idx); }
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'portal'; return m;
  }

  /** The burning lamps themselves: a bright bulb with a soft halo that always faces the camera. One draw call for all. */
  private lampLight(): void {
    const l = this.glows.filter(q => q.r > 1); if (!l.length) return;
    const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    const at = new Float32Array(l.length * 4), col = new Float32Array(l.length * 3); l.forEach((q, i) => { at.set([q.p.x, q.p.y + 0.12, q.p.z, i * 1.7], i * 4); const m = Math.max(q.r, q.g, q.b); col.set([q.r / m, q.g / m, q.b / m], i * 3); });
    geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3)); geo.instanceCount = l.length;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.lampTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aAt; attribute vec3 aCol; varying vec2 vP; varying vec3 vC; uniform float uTime;
        void main() { vP = position.xy; vec4 c = viewMatrix * vec4(aAt.xyz, 1.0); float d = -c.z, fl = 0.92 + 0.08 * sin(uTime * 11.0 + aAt.w * 3.0) * sin(uTime * 6.3 + aAt.w);
          vC = aCol * fl * smoothstep(170.0, 90.0, d) * smoothstep(0.8, 3.0, d); c.xyz += normalize(-c.xyz) * 0.25; c.xy += position.xy * (0.85 + 0.012 * d); gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 vP; varying vec3 vC; void main() { float r = length(vP); if (r > 1.0) discard; float h = pow(1.0 - r, 2.6), b = smoothstep(0.20, 0.07, r); gl_FragColor = vec4(vC * h * 1.1 + mix(vC, vec3(1.0, 0.93, 0.78), 0.7) * b * 7.0, 1.0); }`,
    });
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 3; m.name = 'lampLight'; this.own.push(geo); this.ownMat.push(mat); this.group.add(m); this.lamps = m;
  }

  private lift(r: Route, rng: Rng, put: (n: string, p: THREE.Vector3, yaw: number, scale?: number, tilt?: number) => void): void {
    // At the top the rope you ride is anchored inside the take-off ramp and the one coming back turns around a wheel at the first tower. At the bottom both reach the wheel under a gate across the road.
    const main = this.track.main, END = 20, T0 = 40, y1 = P(r, r.length, 0).y;
    const at = (s: number, side: number): THREE.Vector3 => { const t = clamp(s, 0, r.length), over = s - t, p = P(r, t, side, 0); p.x += r.at(r.fx, t) * over; p.z += r.at(r.fz, t) * over; p.y += over < 0 ? -0.06 + over * 0.5 : lerp(side ? 0.35 : -0.06, 1.7, smooth(clamp01(over / END))); return p; };
    const mat = new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.38, metalness: 0.85 }); this.ownMat.push(mat);
    for (const [side, rad] of [[0, 0.085], [4.8, 0.06]] as const) { const pts: THREE.Vector3[] = []; for (let s = side ? T0 : -4; s < r.length + END - 2; s += 6) pts.push(at(s, side)); pts.push(at(r.length + END, side)); const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, rad, 6); this.own.push(g); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.matrixAutoUpdate = false; this.group.add(m); }
    const tower = this.lib.has('lift_tower') ? this.lib.extra('lift_tower').cable as number[][] : null, H = tower ? tower[0][1] : 11;
    for (let s = 40; s < r.length - 20; s += 58) { const p = P(r, s, 2.4), y = r.at(r.y, s) - H - 0.15, gy = this.terrain.height(p.x, p.z); p.y = y; put('lift_tower', p, r.at(r.yaw, s), 1); if (gy < y - 0.4) this.posts.push({ x: p.x, y: gy - 1, z: p.z, h: y - gy + 1.4 }); }
    for (let s = T0 + 14, k = 0; s < r.length; s += 23, k++) put('lift_chair', at(s, 4.8), r.at(r.yaw, s) + Math.PI, 1);
    { const w = at(T0, 2.4), e = at(r.length + END, 2.4); w.y = P(r, T0, 0).y + 0.2; e.y = y1 + 1.7; put('bull_wheel', w, r.at(r.yaw, T0), 1); put('bull_wheel', e, r.at(r.yaw, r.length), 1);
      let s = 0, best = 1e9; for (let q = 0; q < main.length; q++) { const d = Math.hypot(main.at(main.x, q) - e.x, main.at(main.z, q) - e.z); if (d < best) { best = d; s = q; } }
      const p = P(main, s, 0, 0); p.y = e.y + 1.3 - 9.4; put('lift_portal', p, main.at(main.yaw, s), 1); for (const d of [-14, 14]) { const q = P(main, s, d); this.keep.push({ x: q.x, z: q.z, r: 5 }); } }
    void rng;
  }

  private iceWall(r: Route, s0: number, s1: number, mat: THREE.Material): THREE.Mesh {
    const H = 9.5, A = 44, B = 14, pos: number[] = [], w: number[] = [], idx: number[] = [], c = (s0 + s1) / 2, fx = -r.at(r.fz, c), fz = r.at(r.fx, c);   // f points away from the road
    const face = (dir: number): void => { const b = pos.length / 3; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      const u = i / A * 2 - 1, v = j / B, s = lerp(s0, s1, i / A), top = 1.0 + H * Math.max(0, 1 - 0.20 * u * u - 0.62 * u ** 8) * (0.80 + 0.26 * noise2(Math.floor(i * 0.42) * 1.7, s0, 3) + 0.08 * noise2(i * 0.6, 4, 5)), h = v * top - 1.4;
      const th = (1.7 * (1 - v * v * 0.7) + noise2(i * 0.32, j * 0.5 + dir * 9, 12) * 0.8 + noise2(i * 0.9, j * 1.2 + dir * 5, 13) * 0.3) * Math.sqrt(Math.max(0.05, 1 - Math.pow(Math.abs(u), 8))) * (v > 0.98 ? 0.1 : 1);
      const p = P(r, s, r.at(r.hw, s) + 3.0 + 0.10 * h + Math.max(dir < 0 ? -2.75 - 0.10 * h : 0, th * dir), 0); p.y = r.at(r.y, s) + h; pos.push(p.x, p.y, p.z); w.push(1, 0, v > 0.92 ? 0.8 : 0, 0); }
      const n = A + 1; for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const q = b + j * n + i; if (dir < 0) idx.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); else idx.push(q, q + 1, q + n, q + 1, q + n + 1, q + n); } };
    face(-1); face(1);
    const g = this.geo(pos, w, idx), N = g.getAttribute('normal') as THREE.BufferAttribute, half = N.count / 2; let f = 0; for (let i = 0; i < half; i++) f += N.getX(i) * fx + N.getZ(i) * fz;
    if (f > 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; } g.setIndex(idx); g.computeVertexNormals(); }
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.name = 'icewall'; return m;
  }

  /** Dark water with a broken white rim and drifting floes. */
  private lakeHole(r: Route, s: number, d: number, rs: number, rd: number): THREE.Mesh {
    const o = P(r, s, d, 0.05), fx = r.at(r.fx, s), fz = r.at(r.fz, s), pos: number[] = [0, 0, 0], col: number[] = [0.004, 0.03, 0.05], idx: number[] = [], N = 40, RI = 5;
    for (let j = 1; j <= RI; j++) for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, jag = j >= RI - 1 ? 1 + 0.16 * noise2(Math.cos(a) * 2.2 + s, Math.sin(a) * 2.2, 5) + 0.08 * noise2(Math.cos(a) * 6, Math.sin(a) * 6 + s, 6) : 1, k = [0, 0.4, 0.75, 0.9, 1.0, 1.13][j] * jag, u = Math.sin(a) * rs * k, v = Math.cos(a) * rd * k; pos.push(fx * u - fz * v, j === 4 ? 0.05 : j === 5 ? 0.0 : -0.01, fz * u + fx * v); const q = j < 3 ? [0.004, 0.035, 0.06] : j === 3 ? [0.02, 0.12, 0.18] : [0.8, 0.9, 0.95]; col.push(q[0], q[1], q[2]); }
    for (let i = 0; i < N; i++) { idx.push(0, 1 + i, 1 + (i + 1) % N); for (let j = 0; j < RI - 1; j++) { const a = 1 + j * N + i, b = 1 + j * N + (i + 1) % N; idx.push(a, a + N, b, b, a + N, b + N); } }
    const g = this.geo(pos, null, idx); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const N2 = g.getAttribute('normal') as THREE.BufferAttribute; if (N2.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; } g.setIndex(idx); g.computeVertexNormals(); }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); this.ownMat.push(mat);
    const m = new THREE.Mesh(g, mat); m.position.copy(o); m.receiveShadow = true; m.name = 'hole'; return m;
  }

  /** A heap of broken snow blocks. */
  private slab(r: number, seed: number): THREE.Object3D {
    // a thick block of wind-packed snow: a soft cushion on top, a broken edge in layers all around, rough underneath
    const g = new THREE.Group(), A = 96, B = 44, pos: number[] = [], col: number[] = [], idx: number[] = [], n = A + 1;
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      const a = (i % A) / A * Math.PI * 2, t = j / B, ca = Math.cos(a), sa = Math.sin(a), side = smoothstep(0.26, 0.38, t) * (1 - smoothstep(0.74, 0.9, t)), f = (0.5 - t) * Math.PI, facet = Math.abs(noise2(ca * 2.1 + seed, sa * 2.1, 7));
      // layers of old snow stick out differently, blocks have broken out of the edge
      const lay = Math.floor(t * 15 + noise2(ca * 0.9 + seed, sa * 0.9, 9) * 1.6), step = noise2(lay * 7.3 + seed, 0.5, 10), bite = Math.floor(noise2(ca * 3.2 + seed, sa * 3.2 + lay * 0.35, 8) * 3.2) / 3.2, grit = noise2(ca * 13 + seed, sa * 13 + t * 21, 11);
      const out = 1 + 0.20 * noise2(ca * 1.5 + seed, sa * 1.5, 4) + 0.10 * facet + side * (0.045 * step + 0.10 * bite + 0.022 * grit);
      const R = r * 1.08 * Math.pow(Math.max(0, Math.cos(f)), 0.5) * out * (1 - 0.20 * smoothstep(0.55, 0.95, t)), up = Math.sin(f), x = ca * R, z = sa * R, rough = noise2(x * 0.8 + seed, z * 0.8, 5), lump = noise2(x * 2.6 + seed, z * 2.6, 12);
      pos.push(x, up > 0 ? 1.95 * Math.pow(up, 0.6) * (1 + 0.16 * rough) + 0.07 * lump * up : -1.15 * Math.pow(-up, 0.7) * (1 + 0.5 * rough) - 0.16 * Math.max(0, lump) * -up, z);
      const deep = clamp01(side * (0.34 - 0.55 * step - 0.75 * bite - 0.35 * grit) + 0.42 * smoothstep(0.7, 1, t)); col.push(lerp(0.96, 0.50, deep), lerp(0.97, 0.62, deep), lerp(0.99, 0.80, deep));
    }
    for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const q = j * n + i; idx.push(q, q + 1, q + n, q + 1, q + n + 1, q + n); }
    const geo = this.geo(pos, null, idx), N = geo.getAttribute('normal') as THREE.BufferAttribute; geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); if (N.getY(n * 3) < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; } geo.setIndex(idx); geo.computeVertexNormals(); }
    for (let j = 0; j <= B; j++) { const p0 = j * n, p1 = p0 + A, v = new THREE.Vector3(N.getX(p0) + N.getX(p1), N.getY(p0) + N.getY(p1), N.getZ(p0) + N.getZ(p1)).normalize(); for (const q of [p0, p1]) N.setXYZ(q, v.x, v.y, v.z); }
    if (!this.packed) { this.packed = packedSnow(); this.ownMat.push(this.packed); }
    const m = new THREE.Mesh(geo, this.packed); m.castShadow = m.receiveShadow = true; g.add(m);
    nearFade(g, 1.75);   // a block between the camera and the driver never hides the driver
    return g;
  }

  /** Cells of the land mesh that would block a tunnel mouth. */
  readonly holeAt = (x: number, z: number): boolean => {
    for (const t of this.tunnels) for (const [s0, dir] of [[t.a, 1], [t.b, -1]] as const) {
      const r = t.r, cx = r.at(r.x, s0), cz = r.at(r.z, s0), fx = r.at(r.fx, s0) * dir, fz = r.at(r.fz, s0) * dir, dx = x - cx, dz = z - cz, s = dx * fx + dz * fz, d = -dx * fz + dz * fx;
      if (s > -5.5 && s < 7.5 && Math.abs(d) < r.at(r.hw, s0) + 3.6) return true;
    }
    return false;
  };

  inside(r: Route, s: number, out: InsideInfo): InsideInfo {
    out.kind = null; out.amount = 0;
    for (const t of this.tunnels) if (t.r === r) { const k = smoothstep(-4, 12, Math.min(s - t.a, t.b - s)); if (k > 0) { out.kind = t.kind; out.amount = k; } }
    return out;
  }

  /** Mirrors the state of the simulation. */
  update(dt: number, time: number, race: Race | null, eye: THREE.Vector3): void {
    this.lampTime.value = time % 1000; if (this.lamps) this.lamps.visible = this.tunnels.some(t => { const m = (t.a + t.b) / 2, x = t.r.at(t.r.x, m) - eye.x, z = t.r.at(t.r.z, m) - eye.z; return Math.hypot(x, z) < (t.b - t.a) / 2 + 60; });
    // the inside of the tunnels is only drawn from nearby: the hill hides it anyway
    for (const l of this.lit) { const b = l.geometry.boundingSphere!; l.visible = Math.hypot(b.center.x - eye.x, b.center.z - eye.z) < b.radius + 150; }
    if (!race) return; const m = race.mountain;
    for (const w of this.walls) w.visible = !m.wallOpen;
    if (m.bridgeDown && this.bridgeT < 0) this.bridgeT = 0;
    if (this.bridgeT >= 0) { this.bridgeT += dt; for (const f of this.falls) if (this.bridgeT > f.delay && f.o.visible) { f.vy -= 16 * dt; f.o.position.y += f.vy * dt; f.o.rotation.x += f.rx * dt; f.o.rotation.z += f.rz * dt; if (f.o.position.y < f.y - 34) f.o.visible = false; } }
    if (m.lakeBroken) for (const h of this.holes) { if (h.t < 0) { h.t = 0; h.m.visible = true; } h.t = Math.min(1, h.t + dt * 2.2); h.m.scale.set(smooth(h.t), 1, smooth(h.t)); h.m.position.y += Math.sin(time * 2) * 0.0002; }
    for (let i = 0; i < this.slabs.length && i < m.slabs.length; i++) {
      const s = this.slabs[i], q = m.slabs[i], t = q.state === 'wait' ? 0 : q.state === 'down' ? 1 : clamp01(q.t / 1.25), k = smooth(clamp01(t * 1.15)) * 0.4 + t * 0.6, f = s.from;   // slides off, then falls
      s.o.position.set(lerp(f.x, s.x, k), lerp(f.y, s.y, t * t), lerp(f.z, s.z, k)); s.o.rotation.set((1 - t) * s.lean + Math.sin(t * Math.PI) * 0.5, s.yaw, Math.sin(t * Math.PI) * 0.25, 'YXZ');
    }
    for (let i = 0; i < this.groomers.length && i < m.groomers.length; i++) {
      const o = this.groomers[i], q = m.groomers[i], r = q.route, at = (ds: number, dd: number): number => { const p = r.at(r.fx, q.s), z = r.at(r.fz, q.s), y = race.track.ground(r, q.x + p * ds - z * dd, q.z + z * ds + p * dd, { s: q.s + ds, d: q.d + dd }); return y === -Infinity ? q.y : y; };
      const d = Math.hypot(q.x - eye.x, q.z - eye.z), shake = q.speed > 0.3 ? Math.sin(time * 31) * 0.006 : 0; o.near.visible = d < 46; o.far.visible = d >= 46 && d < 420; const m0 = o.near.visible ? o.near : o.far; if (d >= 420) continue;
      const f = at(2, 0), b = at(-2, 0), l = at(0, -1.5), rr = at(0, 1.5); m0.position.set(q.x, (f + b + l + rr) / 4 + shake, q.z);
      m0.rotation.set(-Math.atan2(f - b, 4), q.yaw, Math.atan2(l - rr, 3), 'YXZ');
    }
    for (let i = 0; i < this.icicles.length && i < m.icicles.length; i++) {
      const o = this.icicles[i], q = m.icicles[i], y = q.y + (o.userData.top as number ?? 5.4); o.visible = q.state !== 'broken' || q.t > 5;
      o.position.set(q.x + (q.state === 'shake' ? Math.sin(time * 70) * 0.05 : 0), q.state === 'fall' ? y - 5.4 * Math.pow(q.t / 0.42, 2) : q.state === 'broken' && q.t > 5 ? y + (7 - q.t) * 0.7 : y, q.z);
    }
  }
  /** The part of the bridge that can fall. One baked mesh per material while it is whole, single planks while it falls. */
  private readonly deck: THREE.Mesh[] = [];
  private buildDeck(): void {
    if (!this.falls.length) return; const byMat = new Map<THREE.Material, { geo: THREE.BufferGeometry[]; m: THREE.Mesh }>();
    for (const f of this.falls) { f.o.updateMatrixWorld(true); f.o.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const e = byMat.get(m.material as THREE.Material) ?? { geo: [], m }; e.geo.push(m.geometry.clone().applyMatrix4(m.matrixWorld)); byMat.set(m.material as THREE.Material, e); }); f.o.visible = false; }
    for (const [mat, e] of byMat) { const g = mergeGeometries(e.geo); for (const q of e.geo) q.dispose(); if (!g) continue; const m = new THREE.Mesh(g, mat); m.customDepthMaterial = e.m.customDepthMaterial; m.castShadow = m.receiveShadow = true; m.name = 'deck'; this.deck.push(m); this.group.add(m); }
  }
  /** Middle of the cracked wall at the far end of its shortcut, which breaks together with the first one. */
  get farWall(): THREE.Vector3 | null { const g = this.walls[1]?.geometry; if (!g) return null; if (!g.boundingSphere) g.computeBoundingSphere(); return g.boundingSphere!.center; }
  /** Where a cornice hangs before it falls. */
  rim(id: string): THREE.Vector3 | undefined { return this.slabs.find(q => q.id === id)?.from; }
  reset(): void { this.bridgeT = -1; for (const d of this.deck) d.visible = true; for (const f of this.falls) { f.o.visible = false; f.vy = 0; f.o.position.copy(f.base); f.o.rotation.copy(f.rot); } for (const h of this.holes) { h.t = -1; h.m.visible = false; } for (const s of this.slabs) s.o.visible = false; for (const w of this.walls) w.visible = true; }
  dispose(): void { for (const g of this.own) g.dispose(); for (const m of this.ownMat) m.dispose(); this.group.clear(); }
}
void propMaterial; export type { PropField };

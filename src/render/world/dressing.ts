// Decides where trees, rocks, signs, houses and everything else stand. Pure placement, same result every time.
import type { Stone } from './drifts';
import { Rng, clamp, fbm, lerp, noise2, smoothstep } from '../../sim/math';
import { STEP, type Route, type Track } from '../../sim/track';
import type { PropItem, PropLibrary } from '../props/PropLibrary';
import type { Terrain } from './terrain';
import { NET_OUT, netRuns } from './nets';

type Mix = [string, number][];
interface Zone { trees: number; mix: Mix; edge: number; rocks: number; rockMix: Mix; extra?: Mix; extras?: number }
const PINES: Mix = [['pine_a', 1], ['pine_b', 1], ['pine_c', 1], ['pine_small', 0.55]];
const ROCKS: Mix = [['rock_a', 1], ['rock_b', 1], ['rock_c', 0.7], ['rock_d', 0.45], ['rock_e', 0.3]];
/** trees/rocks = share of 5.5 m cells that get one, edge = metres outside the road where they start */
const ZONES: Record<string, Zone> = {
  summit: { trees: 0.012, mix: [['pine_dead', 1], ['pine_small', 1]], edge: 9, rocks: 0.035, rockMix: ROCKS },
  forest: { trees: 0.86, mix: PINES, edge: 3.6, rocks: 0.02, rockMix: ROCKS },
  glacier: { trees: 0.03, mix: PINES, edge: 26, rocks: 0.018, rockMix: ROCKS, extra: [['ice_spire_a', 1], ['ice_spire_b', 1], ['ice_boulder', 1.2]], extras: 0.075 },
  lake: { trees: 0.42, mix: PINES, edge: 5, rocks: 0.02, rockMix: ROCKS },
  split: { trees: 0.42, mix: PINES, edge: 11, rocks: 0.05, rockMix: ROCKS },
  waterfall: { trees: 0.10, mix: PINES, edge: 14, rocks: 0.03, rockMix: ROCKS, extra: [['ice_spire_a', 1], ['ice_spire_b', 1], ['ice_boulder', 1]], extras: 0.065 },
  avalanche: { trees: 0.055, mix: [['pine_dead', 1], ['pine_small', 0.8], ['pine_b', 0.8]], edge: 7, rocks: 0.05, rockMix: ROCKS },
  village: { trees: 0.17, mix: PINES, edge: 24, rocks: 0.008, rockMix: ROCKS },
  ridge: { trees: 0.02, mix: [['pine_dead', 1], ['pine_small', 1]], edge: 9, rocks: 0.04, rockMix: ROCKS },
  canyon: { trees: 0.12, mix: PINES, edge: 12, rocks: 0.05, rockMix: ROCKS },
  valley: { trees: 0.34, mix: PINES, edge: 4, rocks: 0.02, rockMix: ROCKS },
  lava: { trees: 0.012, mix: [['pine_dead', 1]], edge: 9, rocks: 0.10, rockMix: ROCKS },
  crystal: { trees: 0.02, mix: PINES, edge: 20, rocks: 0.02, rockMix: ROCKS, extra: [['cave_crystal_a', 1], ['cave_crystal_b', 1], ['ice_spire_a', 0.7]], extras: 0.06 },
};
function choose(m: Mix, q: number): string { let t = 0; for (const [, w] of m) t += w; q *= t; for (const [n, w] of m) { q -= w; if (q <= 0) return n; } return m[0][0]; }

export interface Dressing { fans: { s: number; x: number; y: number; z: number; yaw: number }[]; items: PropItem[]; poles: { x: number; y: number; z: number; right: boolean }[]; lanterns: { x: number; y: number; z: number }[]; stones: Stone[] }

/** The steaming pool with the cheering bathers, right behind the finish line. */
export function springAt(track: Track): { x: number; y: number; z: number; yaw: number } { const m = track.main, s = track.finish + 13, p = track.pointOn(m, s, m.at(m.hw, s) + 5.6, 0); return { x: p.x, y: m.at(m.y, s) - 0.1, z: p.z, yaw: m.at(m.yaw, s) }; }
/** The ground a stone lies on, packed into one number that takes the place of its tint: its depth in the snow (m) and the slope there. The shader lets the snow drift up at its foot. */
export function lieOn(deep: number, sx: number, sz: number): number { const b = (v: number): number => Math.round(clamp(v, 0, 1) * 255); return -(b(sx / 3 + 0.5) * 65536 + b(deep / 2.55) * 256 + b(sz / 3 + 0.5)); }
export function dress(track: Track, terrain: Terrain, lib: PropLibrary, density: number, taken: readonly { x: number; z: number; r: number }[] = []): Dressing {
  const items: PropItem[] = [], poles: Dressing['poles'] = [], lanterns: Dressing['lanterns'] = [], stones: Stone[] = [], rng = new Rng(track.def.seed * 977 + 5), m = track.main, missing = new Set<string>();
  const put = (name: string, x: number, y: number, z: number, yaw: number, scale = 1, tilt = 0, tint?: number): void => { if (!lib.has(name)) { missing.add(name); return; } items.push({ name, x, y, z, yaw, scale, tilt, tint }); };
  const lie = (x: number, y: number, z: number, h = 1.2): number => lieOn(terrain.height(x, z) - y, (terrain.height(x + h, z) - terrain.height(x - h, z)) / (2 * h), (terrain.height(x, z + h) - terrain.height(x, z - h)) / (2 * h));
  const P = (r: Route, s: number, d: number): { x: number; z: number } => { const cx = r.at(r.x, s), cz = r.at(r.z, s), fx = r.at(r.fx, s), fz = r.at(r.fz, s); return { x: cx - fz * d, z: cz + fx * d }; };
  /** on the ground beside the main road, facing it when face = true */
  const beside = (name: string, s: number, d: number, face: number, scale = 1, sink = 0): void => { const p = P(m, s, d); put(name, p.x, terrain.height(p.x, p.z) - sink, p.z, m.at(m.yaw, s) + face, scale); };
  // places other things need: no trees there
  const keep: { x: number; z: number; r: number }[] = [...taken];
  /** Would something here stand on a road, also on one of the side routes? */
  const blocks = (x: number, z: number): boolean => { terrain.height(x, z); return terrain.near.out < 0.7; };
  const free = (x: number, z: number): boolean => { for (const k of keep) if ((x - k.x) ** 2 + (z - k.z) ** 2 < k.r * k.r) return false; return true; };
  for (const r of track.routes) {
    const look = r.side?.look; if (!look || terrain.open(r)) continue;
    // tunnels: clear the mouths; bridge and cable: clear the whole corridor
    for (let s = 0; s < r.length; s += 6) { const mouth = s < r.sepS + 34 || s > r.joinS - 34, all = look === 'bridge' || look === 'cable'; if (mouth || all) { const i = r.idx(s); keep.push({ x: r.x[i], z: r.z[i], r: r.hw[i] + (all ? 5 : 6) }); } }
  }
  // places to remember in the middle of the run: a plane that did not make it over the pass, a hut with fans, an arch of ice before the frozen waterfall
  const fans: Dressing['fans'] = [];
  for (const q of track.def.marks ?? []) {
    const p = P(m, q.s, q.d), yaw = m.at(m.yaw, q.s) + (q.turn ?? 0), r = lib.has(q.prop) ? lib.bounds(q.prop).radius * (q.scale ?? 1) : 0; if (!r) { missing.add(q.prop); continue; }
    if (q.over) {   // spans the road: stands level with it, its ends deep in the walls on both sides
      const y = m.at(m.y, q.s) + (q.dy ?? 0); put(q.prop, p.x, y, p.z, yaw, q.scale); for (const d of [-r * 0.7, -r * 0.45, r * 0.45, r * 0.7]) { const a = P(m, q.s, d); keep.push({ x: a.x, z: a.z, r: 6.5 }); }
      if (q.lamps) for (const d of [-q.lamps, q.lamps]) { const a = P(m, q.s, d); lanterns.push({ x: a.x, y: y + 7.2, z: a.z }); } continue; }
    let lo = Infinity; for (let k = 0; k < 8; k++) lo = Math.min(lo, terrain.height(p.x + Math.cos(k * 0.785) * r * 0.45, p.z + Math.sin(k * 0.785) * r * 0.45)); put(q.prop, p.x, lerp(lo, terrain.height(p.x, p.z), 0.5) + (q.dy ?? 0), p.z, yaw, q.scale); keep.push({ x: p.x, z: p.z, r: q.bay && q.pad ? q.pad[0] * 1.2 : r * 0.9 + 2 });
    for (let k = 0; k < (q.fans ?? 0); k++) { const side = Math.sign(q.d), s = q.s - 9 + k * 2.1 + rng.range(-0.5, 0.5), a = P(m, s, side * (m.at(m.hw, s) + (q.pad ? rng.range(5.2, 6.4) : rng.range(1.7, 3.2)))); fans.push({ s, x: a.x, y: terrain.height(a.x, a.z), z: a.z, yaw: m.at(m.yaw, s) + side * Math.PI / 2 + side * 0.6 + rng.range(-0.3, 0.3) }); keep.push({ x: a.x, z: a.z, r: 2.2 }); }
  }
  // the avalanche gallery: one bay behind the other along the bend
  for (const q of track.def.sheds ?? []) if (q.prop) { const s = (q.s0 + q.s1) / 2, p = P(m, s, 0); put(q.prop, p.x, m.at(m.y, s), p.z, m.at(m.yaw, s), 1, -Math.atan((m.at(m.y, q.s1) - m.at(m.y, q.s0)) / (q.s1 - q.s0))); for (let k = q.s0 - 8; k < q.s1 + 6; k += 5) { const a = P(m, k, 0); keep.push({ x: a.x, z: a.z, r: 17 }); } }
    else for (let s = q.s0 + 2.75; s < q.s1; s += 5.5) { const p = P(m, s, 0); put('shed_bay', p.x, m.at(m.y, s) - 0.05, p.z, m.at(m.yaw, s), 1, -Math.atan(m.at(m.grade, s))); keep.push({ x: p.x, z: p.z, r: 17 }); }
  const S = track.sections, at = (id: string): number => S.find(q => q.id === id)?.s0 ?? -1;

  // --- village: two rows of houses, lanterns, church
  const v0 = at('village');
  if (v0 >= 0) {
    const houses = ['cabin_a', 'chalet', 'cabin_b', 'cabin_a', 'cabin_b', 'chalet']; let h = 0;
    for (const side of [-1, 1]) for (let s = v0 + (side > 0 ? 34 : 18); s < track.finish - 40;) {
      const n = houses[h++ % houses.length]; if (!lib.has(n)) { s += 20; continue; }
      const b = lib.bounds(n), w = b.radius * 1.05, d = side * (m.at(m.hw, s) + b.radius * 0.82 + 3.4), p = P(m, s, d), sc = rng.range(0.94, 1.08);
      let lo = 1e9; for (const [ax, az] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) lo = Math.min(lo, terrain.height(p.x + ax, p.z + az));
      put(n, p.x, lo - 0.15, p.z, m.at(m.yaw, s) - side * Math.PI / 2 + Math.PI + (side > 0 ? 0 : 0) + rng.range(-0.08, 0.08), sc); keep.push({ x: p.x, z: p.z, r: b.radius + 3 });
      // a second row further back
      const d2 = side * (Math.abs(d) + b.radius * 2.6 + rng.range(0, 8)), p2 = P(m, s + 12, d2), n2 = houses[(h * 5 + 2) % houses.length];
      if (rng.next() < 0.75) { put(n2, p2.x, terrain.height(p2.x, p2.z) - 0.4, p2.z, m.at(m.yaw, s) - side * Math.PI / 2 + Math.PI + rng.range(-0.5, 0.5), sc); keep.push({ x: p2.x, z: p2.z, r: 10 }); }
      s += w * 1.75 + rng.range(2, 6);
    }
    beside('church', track.finish - 34, -46, Math.PI / 2, 1.15, 0.3); { const p = P(m, track.finish - 34, -46); keep.push({ x: p.x, z: p.z, r: 15 }); }
    for (let s = v0 + 6, k = 0; s < track.finish - 6; s += 15, k++) { const side = k % 2 ? 1 : -1, d = side * (m.at(m.hw, s) + 1.7), p = P(m, s, d), y = terrain.height(p.x, p.z); put('lantern_post', p.x, y - 0.05, p.z, m.at(m.yaw, s) - side * Math.PI / 2 + Math.PI, 1); lanterns.push({ x: p.x, y: y + 3.4, z: p.z }); }
    // light strings across the street, hung from flag poles
    for (let s = v0 + 16; s < track.finish - 14; s += 33) {
      const hw = m.at(m.hw, s) + 1.6, a = P(m, s, hw), b = P(m, s, -hw), ya = terrain.height(a.x, a.z), yb = terrain.height(b.x, b.z), yaw = m.at(m.yaw, s);
      put('flag_a', a.x, ya, a.z, yaw, 1.3); put('flag_a', b.x, yb, b.z, yaw + Math.PI, 1.3); put('string_lights', (a.x + b.x) / 2, (ya + yb) / 2 + 7.1, (a.z + b.z) / 2, yaw, hw / 3);
    }
    for (let s = v0 + 40; s < track.finish - 30; s += 47) for (const side of [-1, 1]) beside(rng.next() < 0.5 ? 'hay_bale' : 'barrel', s, side * (m.at(m.hw, s) + 2.2), rng.range(0, 6));
  }
  // --- start and finish gates
  for (const [n, s] of [['banner_arch_start', track.start + 3], ['banner_arch_finish', track.finish]] as const) { const p = P(m, s, 0); if (lib.has(n)) put(n, p.x, m.at(m.y, s) - 0.1, p.z, m.at(m.yaw, s) + Math.PI, clamp((m.at(m.hw, s) * 2 + 3) / 21, 0.9, 1.6)); }
  for (const [s0, s1, step] of [[2, track.start + 40, 9], [track.finish - 60, track.finish + 60, 11]] as const) for (let s = s0; s < s1; s += step) for (const side of [-1, 1]) beside('flag_a', s, side * (m.at(m.hw, s) + 2.6), rng.range(-0.4, 0.4), rng.range(0.9, 1.15));
  // --- finish: hot spring for the crowd, stands
  { const p = springAt(track); put('hot_spring_pool', p.x, p.y, p.z, p.yaw + Math.PI / 2, 1.15); keep.push({ x: p.x, z: p.z, r: 16 }); for (const [k, side] of [[-22, -1], [-13.5, -1], [-5, -1], [12, -1], [34, -1], [-19, 1], [-10.5, 1]]) { const s = track.finish + k; beside('grandstand', s, side * (m.at(m.hw, s) + 6.6), side * Math.PI / 2, 1, 0.1); } }

  // --- room for the safety nets (nets.ts)
  const runs = netRuns(track), netted = (s: number, side: number): boolean => runs.some(q => q[2] === side && s > q[0] - 4 && s < q[1] + 4);
  for (const [s0, s1, side] of runs) for (let s = s0; s <= s1; s += 3) { const p = P(m, s, side * (m.at(m.hw, s) + NET_OUT + 0.4)); keep.push({ x: p.x, z: p.z, r: 2.1 }); }
  // --- fences and arrows by edge kind and bend
  for (const [side, edge] of [[-1, m.left], [1, m.right]] as const) {
    let lastSign = -100;
    for (let s = 6; s < m.length - 6; s += 3) {
      const i = m.idx(s), hw = m.hw[i], k = m.k[i], outer = k * side < -0.004;
      if (track.partner(m, s) || track.gapAt(m, s, side * hw)) continue;
      if (edge[i] === 'fence' || (edge[i] === 'street' && s < track.finish - 66)) beside('fence', s, side * (hw + 1.1), Math.PI / 2);
      // the arrow stands where you look when the bend starts
      if (outer && Math.abs(k) > 0.009 && Math.abs(m.at(m.k, s - 24)) < 0.006 && s - lastSign > 60) { lastSign = s; for (const o of [14, 30]) { let d = hw + 3.2; for (let p = P(m, s + o, side * d); d < hw + 16 && blocks(p.x, p.z); p = P(m, s + o, side * d)) d += 0.8; beside(k > 0 ? 'sign_arrow_right' : 'sign_arrow_left', s + o, side * d, Math.PI, 1.15); } }
    }
  }
  // --- the tip of the island where two roads part or meet: a few rocks, seen from afar and from both sides
  for (const r of track.routes) if (r.side && r.side.look !== 'cable' && r.side.look !== 'icewall') for (const end of [0, 1]) {
    const q = { s: end ? r.mergeS0 : r.forkS0, d: 0 }; let n = 0;
    for (let k = 0; k < 40 && n < 3; k++) {
      const s = end ? r.joinS + 14 - k * 2 : r.sepS - 14 + k * 2; track.project(m, r.at(r.x, s), r.at(r.z, s), q, 60);
      const E = P(m, q.s, Math.sign(q.d) * m.at(m.hw, q.s)), S = P(r, s, 0), L = Math.hypot(E.x - S.x, E.z - S.z), f = r.at(r.hw, s) / Math.max(1, L), gap = L - r.at(r.hw, s); if (gap < 2.6 + n * 1.7) continue;
      const x = (E.x + S.x + (E.x - S.x) * f) / 2, z = (E.z + S.z + (E.z - S.z) * f) / 2, name = ['rock_c', 'rock_d', 'rock_e'][n]!, R = Math.min(gap * 0.4, 1.5 + n * 0.9); n++;
      if (!lib.has(name) || blocks(x, z)) continue; let lo = 1e9; for (let a = 0; a < 6; a++) lo = Math.min(lo, terrain.height(x + Math.cos(a * 1.05) * R * 0.7, z + Math.sin(a * 1.05) * R * 0.7));
      { const y = Math.max(lo, terrain.height(x, z) - R * 0.5) - 0.2; put(name, x, y, z, rng.range(0, 6.28), R / lib.bounds(name).radius, 0, lie(x, y, z)); } keep.push({ x, z, r: R + 1.5 });
    }
  }
  // the outer wall right behind the mine would end in a square corner
  { const r = track.routes.find(q => q.side?.look === 'mine'); if (r) for (const [ds, out, name, R] of [[-9, 3.3, 'rock_e', 3.0], [-3.5, 2.9, 'rock_d', 2.3], [2, 2.6, 'rock_c', 1.7]] as const) { const s = r.joinS + ds; let o = out, p = P(r, s, -(r.at(r.hw, s) + o)); while (blocks(p.x, p.z) && o < 7) { o += 0.5; p = P(r, s, -(r.at(r.hw, s) + o)); }
    if (lib.has(name)) { put(name, p.x, Math.min(terrain.height(p.x, p.z), r.at(r.y, s) + 1.6) - 0.35 * R, p.z, s * 2.3, R / lib.bounds(name).radius); keep.push({ x: p.x, z: p.z, r: R + 1 }); } } }
  // --- what is ahead
  const sign = (n: string, s: number, side: number): void => {   // at the foot of the bank, deep enough that no side of it hangs in the air
    let p = P(m, s, side * (m.at(m.hw, s) + 0.9)); for (let o = 1.7; o < 16 && blocks(p.x, p.z); o += 0.8) p = P(m, s, side * (m.at(m.hw, s) + o)); let y = Infinity; for (let k = 0; k < 8; k++) y = Math.min(y, terrain.height(p.x + Math.cos(k * 0.785) * 0.75, p.z + Math.sin(k * 0.785) * 0.75));
    put(n, p.x, y + 0.06, p.z, m.at(m.yaw, s) + Math.PI + side * 0.25, 1.25); };
  for (const r of track.routes) {
    const look = r.side?.look; if (!look) continue; const first = r.side!.points[0], right = 'main' in first && first.d > 0 ? 1 : -1;
    const n = ({ bridge: 'sign_bridge', cable: 'sign_lift', lake: 'sign_lake', cave: 'sign_ice', mine: 'sign_mine', icewall: 'sign_ice', trail: 'sign_arrow_right' } as Record<string, string>)[look];
    if (n && look !== 'icewall') { sign(n, r.mainS[0] - 26, right); if (look === 'bridge' || look === 'lake') sign(n, r.mainS[0] - 60, right); }
  }
  // a gate over the road names all three ways well before the split
  { const split = track.sections.find(q => q.id === 'split'); if (split && lib.has('split_gate')) { const at = split.s0 - 26, p = P(m, at, 0); put('split_gate', p.x, m.at(m.y, at) - 0.1, p.z, m.at(m.yaw, at) + Math.PI); keep.push({ x: p.x, z: p.z, r: 13 }); } }
  for (const q of m.ramps) if (q.height > 3 && q.kind !== 'wood') for (const side of [-1, 1]) sign('sign_jump', q.s0 - 34, side);
  // --- a flag on each side of a jump, so the lip is seen from far away
  for (const q of m.ramps) for (const side of [-1, 1]) { const hw = m.at(m.hw, q.s1), e = side < 0 ? q.d0 ?? -99 : q.d1 ?? 99; if (Math.abs(e) < hw - 2.5 || (side < 0 ? m.left : m.right)[m.idx(q.s1)] === 'shed') continue; const p = P(m, q.s1 - 0.5, side * (hw + 1.1)); if (!track.partner(m, q.s1)) put('flag_a', p.x, terrain.height(p.x, p.z), p.z, m.at(m.yaw, q.s1) + (side > 0 ? 0 : Math.PI), 0.85); }
  // --- icicles along the edge of the frozen falls
  for (const q of m.ramps) if (q.kind === 'ice' && q.height > 5) { const hw = m.at(m.hw, q.s1);
    // columns of ice in both corners, where the falls meet the cliff
    for (const side of [-1, 1]) for (let k = 0; k < 6; k++) {
      const d = side * (hw + 3.4 + k * 1.6 + rng.range(-0.4, 0.4)), s = q.s1 + rng.range(0.5, 1.5) + (k % 2) * 1.1, p = P(m, s, d); put(k % 3 === 2 ? 'ice_boulder' : k % 2 ? 'ice_spire_b' : 'ice_spire_a', p.x, terrain.height(p.x, p.z) - 0.5, p.z, rng.range(0, 6), k % 3 === 2 ? rng.range(1.5, 2.1) : rng.range(1.5, 2.3)); }
    for (let d = -hw - 5.5; d < hw + 5.5; d += rng.range(1.7, 2.9)) { const p = P(m, q.s1 + (q.height > 7 ? 0.75 : -0.1), d), y = track.ground(m, p.x, p.z, { s: q.s1 - 0.6, d }); if (y > -1e5) put(rng.next() < 0.5 ? 'icicles_a' : 'icicles_b', p.x, y - 0.15, p.z, m.at(m.yaw, q.s1) + rng.range(-0.2, 0.2), rng.range(0.7, 1.25)); } }
  // --- obstacles in the road
  for (const r of track.routes) for (const o of r.obstacles) {
    if (o.kind === 'groomer') continue;
    const p = P(r, o.s, o.d), y = track.ground(r, p.x, p.z, { s: o.s, d: o.d }), yy = y === -Infinity ? r.at(r.y, o.s) : y;
    if (o.kind === 'hay') { put('hay_stack', p.x, yy - 0.05, p.z, m.at(m.yaw, o.s) + rng.range(-0.25, 0.25), 1); continue; }
    const n = o.kind === 'tree' ? 'pine_b' : o.kind === 'rock' ? (o.r > 1.6 ? 'rock_c' : 'rock_b') : o.kind === 'ice' ? 'ice_boulder' : o.kind === 'cart' ? 'minecart' : 'rock_a';
    const sc = o.kind === 'tree' ? 1.05 : lib.has(n) ? o.r * 1.12 / lib.bounds(n).radius : 1; const stone = o.kind === 'rock' || o.kind === 'ice', at = (a: number, b: number): number => { const g = track.ground(r, p.x + a, p.z + b, { s: o.s, d: o.d }); return g === -Infinity ? yy : g; }, down = o.kind === 'tree' ? 0.1 : 0.15 * o.r;
    put(n, p.x, yy - down, p.z, rng.range(0, 6.28), sc, 0, stone ? lieOn(down, (at(1, 0) - at(-1, 0)) / 2, (at(0, 1) - at(0, -1)) / 2) : undefined);
    if (stone) stones.push({ x: p.x, z: p.z, r: o.r * 0.92, s: r.at(r.mainS, o.s), ground: (a, b) => at(a - p.x, b - p.z) });
  }
  // --- cliffs along rock walls, ice hanging from ice walls
  for (const [side, edge] of [[-1, m.left], [1, m.right]] as const) for (let s = 10; s < m.length - 10; s += 2) {
    const i = m.idx(s), hw = m.hw[i]; if (track.partner(m, s)) continue;
    if (edge[i] === 'rock' && Math.floor(s / 17) !== Math.floor((s - 2) / 17)) {
      const n = choose([['cliff_a', 1], ['cliff_b', 1], ['cliff_c', 1]], rng.next()); if (!lib.has(n)) { missing.add(n); continue; }
      const b = lib.bounds(n), sc = rng.range(0.55, 0.85), d = side * (hw + 5.5 + b.radius * sc * 0.42), p = P(m, s, d); if (!free(p.x, p.z)) continue;
      // these are faces of rock with a slope of snow behind them: without a hill at their back they would look like a sail, so a whole boulder stands there
      const here = terrain.height(p.x, p.z), h = b.height * sc * 0.58; let bare = false; for (const [ds, dd] of [[0, 9], [-8, 6], [8, 6], [0, 15]]) { const q = P(m, s + ds, d + side * dd); if (terrain.height(q.x, q.z) < here + h * 0.35) bare = true; }
      if (bare) { const w = choose([['rock_c', 1], ['rock_d', 1], ['rock_e', 1]], rng.next()); if (lib.has(w)) { const k = rng.range(2.6, 3.8) / lib.bounds(w).radius; put(w, p.x, here - 0.7, p.z, rng.range(0, 6.28), k, 0, lie(p.x, here - 0.7, p.z)); keep.push({ x: p.x, z: p.z, r: 4.5 }); } continue; }
      put(n, p.x, terrain.height(p.x, p.z) - b.height * sc * 0.42, p.z, m.at(m.yaw, s) - side * Math.PI / 2 + Math.PI + rng.range(-0.25, 0.25), sc); keep.push({ x: p.x, z: p.z, r: b.radius * sc * 0.8 });
    }
    if (edge[i] === 'ice' && Math.floor(s / 13) !== Math.floor((s - 2) / 13) && rng.next() < 0.8) {      // on the shoulder of the wall, never on its steep face
      for (let d = hw + rng.range(3.4, 6.5); d < hw + 24; d += 1.5) {
        const p = P(m, s, side * d), y = terrain.height(p.x, p.z), g = Math.max(Math.abs(terrain.height(p.x + 1.4, p.z) - y), Math.abs(terrain.height(p.x - 1.4, p.z) - y), Math.abs(terrain.height(p.x, p.z + 1.4) - y), Math.abs(terrain.height(p.x, p.z - 1.4) - y)) / 1.4;
        if (g < 0.5) { if (free(p.x, p.z)) beside(choose([['ice_spire_a', 1], ['ice_spire_b', 1], ['ice_boulder', 1]], rng.next()), s, side * d, rng.range(0, 6.28), rng.range(0.6, 1.25), 0.3 + g); break; }
      }
    }
  }
  // --- the gully: rock breaks out of both walls, in groups of a big one and one or two smaller ones
  { const g = new Rng(track.def.seed * 71 + 5); for (const side of [-1, 1] as const) for (let s = 2868 + (side > 0 ? 5 : 0); m === track.main && track.def.id === 'peak' && s < 3230; s += g.range(9, 15)) {
    const i = m.idx(s), edge = side < 0 ? m.left[i] : m.right[i]; if (track.partner(m, s) || (edge !== 'rock' && edge !== 'bank')) continue;
    const big = g.range(1.7, 3.1), n = 2 + Math.floor(g.range(0, 1.99)); let ds = 0;
    for (let k = 0; k < n; k++) {
      const r = k ? big * g.range(0.42, 0.7) : big, nm = choose([['rock_c', 1], ['rock_d', 1], ['rock_e', 1]], g.next()); if (!lib.has(nm)) continue;
      const at = s + ds, x0 = 1.5 + r * 0.9 + g.range(0, 2.6) * (k ? 1 : 0.6), p = P(m, at, side * (m.at(m.hw, at) + x0)); ds = (k % 2 ? -1 : 1) * (r + big * 0.55);
      if (!free(p.x, p.z)) continue;
      put(nm, p.x, terrain.height(p.x, p.z) - r * 0.42, p.z, g.range(0, 6.28), r / lib.bounds(nm).radius);
    }
  } }
  // --- piste poles
  for (const [side, edge] of [[-1, m.left], [1, m.right]] as const) for (let s = 14; s < m.length - 4; s += 13) {
    const i = m.idx(s); if (edge[i] === 'street' || edge[i] === 'fence' || edge[i] === 'shed' || track.partner(m, s) || [-2.5, 0, 2.5].some(o => track.gapAt(m, s + o, side * m.hw[i])) || (edge[i] === 'rock')) continue;
    const p = P(m, s, side * (m.hw[i] + 0.75)); poles.push({ ...p, y: terrain.height(p.x, p.z), right: side > 0 });
  }
  // --- things close to the edge: they rush past and make the speed readable
  for (const side of [-1, 1]) for (let s = 80; s < m.length - 60; s += 5.5) {
    const i = m.idx(s), e = (side < 0 ? m.left : m.right)[i], id = track.sectionAt(s).id; if ((e !== 'bank' && e !== 'drop') || netted(s, side) || track.partner(m, s) || track.gapAt(m, s, side * m.hw[i])) continue;
    const c = fbm(s * 0.021, side * 7.3, 2, 17) + 0.5, p = P(m, s + rng.range(-1.5, 1.5), side * (m.hw[i] + rng.range(1.9, 3.7))); if (!free(p.x, p.z)) continue;
    const near = track.routes.some(r => r !== m && r.side?.entry === 'fork' && (Math.abs(s - r.forkS0) < 34 || Math.abs(s - r.forkS1) < 34)); if (near) continue;
    const y = terrain.height(p.x, p.z), wood = id === 'forest' ? 0.62 : id === 'lake' || id === 'split' ? 0.42 : id === 'avalanche' ? 0.16 : 0.06, q = rng.next(), a = rng.range(0, 6.28);
    if (e === 'bank' && q < wood * clamp(c * 1.5, 0.35, 1.2)) put(id === 'avalanche' ? 'pine_dead' : rng.next() < 0.7 ? 'pine_small' : 'pine_b', p.x, y - 0.15, p.z, a, rng.range(0.55, 1.0), rng.range(-0.05, 0.05), tintOf(rng.next()));
    else if (q > 0.86) put(choose(ROCKS, rng.next()), p.x, y - 0.25, p.z, a, rng.range(0.45, 0.95), rng.range(-0.15, 0.15));
  }
  // --- strings of flags over the road, where it runs straight
  for (let s = 250, last = 0; s < (v0 > 0 ? v0 - 40 : m.length - 80); s += 6) {
    const hw = m.at(m.hw, s) + 1.7, id = track.sectionAt(s).id; if (s - last < (id === 'forest' ? 230 : 330) || Math.abs(m.at(m.k, s)) > 0.006 || track.partner(m, s) || m.left[m.idx(s)] === 'shed' || (track.def.sheds ?? []).some(q => s > q.s0 - 40 && s < q.s1 + 40) || m.gaps.some(g => s > g.s0 - 40 && s < g.s1 + 70) || m.ramps.some(r => s > r.s0 - 6 && s < r.s1 + (r.height > 3 ? 110 : 40)) || (track.def.marks ?? []).some(q => q.over ? Math.abs(q.s - s) < 90 : q.s > s && q.s - s < 85) || id === 'waterfall') continue;
    if (track.routes.some(r => r.side?.look === 'cable' && s > r.forkS0 - 30 && s < r.forkS1 + 20)) continue;
    const a = P(m, s, hw), b = P(m, s, -hw); if (!free(a.x, a.z) || !free(b.x, b.z)) continue; last = s;
    const ya = terrain.height(a.x, a.z), yb = terrain.height(b.x, b.z), yaw = m.at(m.yaw, s), y = Math.max((ya + yb) / 2 + 7.0, m.at(m.y, s) + 7.4);
    put('flag_a', a.x, ya, a.z, yaw, 1.25); put('flag_a', b.x, yb, b.z, yaw + Math.PI, 1.25); put('prayer_flags', (a.x + b.x) / 2, y + 0.4, (a.z + b.z) / 2, yaw, hw / 3);
  }
  // --- life beside the track: wherever its edge stays empty for a while there is a small scene. Spectators behind a fence, a marshal's corner with bales and a flag, or stacked supplies
  { const g = new Rng(track.def.seed * 131 + 9), CRATES = ['crate_dry', 'crate_wood'], near = (x: number, z: number, r: number): boolean => { for (const q of items) if ((q.x - x) ** 2 + (q.z - z) ** 2 < r * r) return true; return false; };
    // the first level ledge beside the road: right at the edge, or up on the rim of the bank or of the ice wall, from where one looks down on the race
    const ledge = (s: number, side: number): number => {
      for (let out = 1.6; out < 15; out += 0.8) {
        const h = (ds: number, o: number): number => { const q = P(m, s + ds, side * (m.at(m.hw, s + ds) + o)); return terrain.height(q.x, q.z); }, y = h(0, out);
        if (Math.abs(h(0, out + 2.6) - y) < 1.05 && Math.abs(h(0, out + 1.3) - y) < 0.6 && Math.abs(h(-5, out + 0.6) - y) < 1.5 && Math.abs(h(5, out + 0.6) - y) < 1.5) return out;
      } return -1; };
    let kind = 0; for (const side of [-1, 1] as const) for (let s = 120 + (side > 0 ? 18 : 0), bare = 0; s < (v0 > 0 ? v0 - 30 : m.length - 90); s += 4) {
      const i = m.idx(s), e = (side < 0 ? m.left : m.right)[i], edge = P(m, s, side * (m.hw[i] + 2.6)); bare = near(edge.x, edge.z, 4.6) ? 0 : bare + 4;
      if (bare < (e === 'ice' ? 52 : 36) || e === 'shed' || e === 'rock' || e === 'fence' || e === 'street' || [-8, 0, 8].some(o => netted(s + o, side) || track.gapAt(m, s + o, side * m.hw[i]))) continue;
      if (m.ramps.some(q => s > q.s0 - 12 && s < q.s1 + 14) || track.routes.some(r => r !== m && r.side?.entry === 'fork' && (Math.abs(s - r.forkS0) < 40 || Math.abs(s - r.forkS1) < 30))) continue;
      const out = ledge(s, side); if (out < 0) continue; const spot = P(m, s, side * (m.at(m.hw, s) + out + 1.2)); if (!free(spot.x, spot.z) || near(spot.x, spot.z, 4)) continue;
      // clear of every road, also of a side route that runs close by
      if ([-8, -4, 0, 4, 8].some(o => { const q = P(m, s + o, side * (m.at(m.hw, s + o) + out + 1.4)); terrain.height(q.x, q.z); return terrain.near.out < 2.2; })) continue;
      const id = track.sectionAt(s).id, wild = id === 'avalanche' || id === 'summit', what = wild ? 1 + kind % 2 : e === 'ice' ? (kind % 2 ? 1 : 0) : kind % 3; kind++; bare = 0; keep.push({ x: spot.x, z: spot.z, r: 7.5 });
      const on = (name: string, ds: number, o: number, face: number, scale = 1, sink = 0.05): void => { const d = side * (m.at(m.hw, s + ds) + out + o), a = P(m, s + ds, d), y0 = terrain.height(a.x, a.z); let low = y0;
        // boxes and bales on a slope are dug in: nothing hangs in the air on the valley side
        if (!name.startsWith('f')) for (const [ax, az] of [[-0.6, 0], [0.6, 0], [0, -0.6], [0, 0.6]]) low = Math.min(low, terrain.height(a.x + ax, a.z + az)); beside(name, s + ds, d, face, scale, sink + (y0 - low)); };
      const fan = (ds: number, o: number, turn: number): void => { const q = s + ds, a = P(m, q, side * (m.at(m.hw, q) + out + o)); fans.push({ s: q, x: a.x, y: terrain.height(a.x, a.z), z: a.z, yaw: m.at(m.yaw, q) + side * Math.PI / 2 + side * turn }); };
      if (what === 0) {
        for (let k = -1; k <= 1; k++) on('fence', k * 3, 0, Math.PI / 2); on('hay_bale', -5.6, 0.6, g.range(-0.3, 0.3)); on('flag_a', 5.2, 0.3, g.range(-0.4, 0.4), 0.95);
        const n = 3 + g.int(3); for (let k = 0; k < n; k++) fan(-3.6 + k * 1.75 + g.range(-0.25, 0.25), g.range(0.9, 1.8), 0.55 + g.range(-0.3, 0.3));
      } else if (what === 1) {
        on('hay_bale', -1.6, 0.1, g.range(-0.2, 0.2)); on('hay_bale', 0.4, 0.2, g.range(-0.2, 0.2)); on('hay_bale', 2.5, 0.1, 1.4 + g.range(-0.2, 0.2)); on('flag_a', -3.4, 0.5, g.range(-0.4, 0.4), 1.1); on('barrel', 4.3, 0.5, g.range(0, 6));
        if (!wild) { fan(-0.4, 1.7, 0.7); if (g.next() < 0.6) fan(1.4, 1.6, 0.5); }
      } else {
        on(CRATES[g.int(2)], -1.0, 0.5, g.range(0, 1.5)); on(CRATES[g.int(2)], 0.7, 0.8, g.range(0, 1.5), 0.9); on('barrel', 2.2, 0.4, g.range(0, 6)); on('barrel', 3.3, 1.0, g.range(0, 6)); on('fence', -4, 0, Math.PI / 2); on('fence', -7, 0, Math.PI / 2);
      }
    } }
  // --- the end of the valley: a big lodge closes the view behind the finish
  if (v0 >= 0) for (const [n, back, d, k] of [['chalet', 16, 0, 1.5], ['cabin_a', 4, -21, 1.15], ['cabin_b', 6, 21, 1.15]] as const) if (lib.has(n)) {
    const e = m.length - 2, p = P(m, e, d), x = p.x + m.at(m.fx, e) * back, z = p.z + m.at(m.fz, e) * back, r = lib.bounds(n).radius * k; let lo = 1e9; for (const [ax, az] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) lo = Math.min(lo, terrain.height(x + ax, z + az));
    put(n, x, lo - 0.1, z, m.at(m.yaw, e) + Math.PI, k); keep.push({ x, z, r: r + 3 }); lanterns.push({ x: x - m.at(m.fx, e) * (r * 0.8), y: lo + 3.2, z: z - m.at(m.fz, e) * (r * 0.8) });
  }
  // --- woods and rocks everywhere else
  const CELL = 5.2, done = new Set<number>(), R = 170;
  for (let i = 0; i < m.n; i += 2) {
    const zone = ZONES[track.sectionAt(i * STEP).id] ?? ZONES.valley; void zone;
    for (let d = -R; d <= R; d += CELL * 0.9) {
      const gx = Math.floor((m.x[i] - m.fz[i] * d) / CELL), gz = Math.floor((m.z[i] + m.fx[i] * d) / CELL), key = (gx + 4000) * 8192 + gz + 4000; if (done.has(key)) continue; done.add(key);
      const h1 = hash(gx, gz, 1), h2 = hash(gx, gz, 2), h3 = hash(gx, gz, 3), h4 = hash(gx, gz, 4), x = (gx + 0.12 + 0.76 * h1) * CELL, z = (gz + 0.12 + 0.76 * h2) * CELL;
      const clump = clamp(fbm(x * 0.018, z * 0.018, 3, 91) * 0.9 + 0.62, 0, 1.25);
      // cheap rejection before the height lookup
      const y = terrain.height(x, z), n = terrain.near, out = n.out; if (out < 1.6) continue;
      const ms = n.route === m ? n.s : n.route.at(n.route.mainS, n.s), Z = ZONES[track.sectionAt(ms).id] ?? ZONES.valley;
      if (!free(x, z)) continue;
      const slope = Math.max(Math.hypot(terrain.height(x + 1.5, z) - y, terrain.height(x, z + 1.5) - y), Math.hypot(terrain.height(x - 1.5, z) - y, terrain.height(x, z - 1.5) - y)) / 1.5;
      const thin = density * (1 - 0.72 * smoothstep(70, R, out)), line = n.route === m ? edgeStart(m, n.s, n.d, Z.edge) : Z.edge;
      if (out > line && h3 < Z.trees * clump * thin && slope < 1.05) { const nm = choose(Z.mix, h4), sc = (0.72 + 0.62 * hash(gx, gz, 5)) * (out < line + 5 ? 0.86 : 1) ; put(nm, x, y - 0.12 - slope * 0.35, z, h1 * 6.28, sc, (h2 - 0.5) * 0.09, tintOf(hash(gx, gz, 6))); continue; }
      const q = hash(gx, gz, 7), heap = (): void => { const g = items[items.length - 1]; if (g && g.x === x && out < 26 && slope < 0.7) stones.push({ x, z, r: lib.bounds(g.name).radius * (g.scale ?? 1) * 0.66, s: ms, ground: (a, b) => terrain.height(a, b) }); };
      if (Z.extra && out > 2.2 && out < 60 && q < (Z.extras ?? 0) * density) { if (slope < 0.6) put(choose(Z.extra, h4), x, y - 0.35 - slope * 1.1, z, h1 * 6.28, 0.6 + 1.0 * hash(gx, gz, 8), 0, lie(x, y - 0.35 - slope * 1.1, z)); heap(); continue; }       // nothing sticks out of a steep wall
      if (out > 2.4 && slope < 1.3 && q > 1 - Z.rocks * (0.4 + clump) * density) put(choose(Z.rockMix, h4), x, y - 0.25 - slope * 0.4, z, h1 * 6.28, 0.5 + 0.8 * hash(gx, gz, 8), (h2 - 0.5) * 0.3, lie(x, y - 0.25 - slope * 0.4, z)), heap();
    }
  }
  if (missing.size) console.info('dressing: not available yet:', [...missing].join(', '));
  void noise2; return { fans, items, poles, lanterns, stones };
}
/** Walls push the trees further out. */
function edgeStart(m: Route, s: number, d: number, e: number): number { const i = m.idx(s), k = d > 0 ? m.right[i] : m.left[i]; return k === 'rock' || k === 'ice' ? Math.max(e, 7) : k === 'bank' ? Math.max(e, 3.6) : e; }
function tintOf(q: number): number { const v = 0.86 + q * 0.14, w = 0.94 + (1 - q) * 0.06; return (Math.round(v * 255) << 16) | (Math.round(255 * Math.min(1, v + 0.05)) << 8) | Math.round(255 * w); }
function hash(x: number, y: number, k: number): number { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

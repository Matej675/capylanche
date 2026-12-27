// The three mountains, written as a list of segments. Turn: + = right. Grade: negative = downhill.
import type { TrackDef } from './track';

/** Track 1: Thunder Peak. */
export const PEAK: TrackDef = {
  id: 'peak', name: 'Thunder Peak', blurb: 'Summit to village. Mind the avalanche.', seed: 11,
  startHeading: 0, startHeight: 780, start: 46, finish: 0,
  main: [
    // 1. Summit: a ridge with a huge view, then a steep opening drop
    { len: 70, grade: -0.05, hw: 10.2, left: 'fence', right: 'fence', section: 'summit' },
    { len: 40, grade: -0.12 },
    { len: 130, grade: -0.38, left: 'bank', right: 'bank' },
    { len: 105, turn: -48, grade: -0.22, right: 'drop' },
    { len: 100, turn: 58, grade: -0.17, right: 'bank', left: 'drop' },
    { len: 70, turn: -14, grade: -0.15, left: 'bank' },
    // 2. Pine forest: flowing drift corners
    { len: 110, turn: 78, grade: -0.14, hw: 8.1, section: 'forest' },
    { len: 46, grade: -0.15 },
    { len: 125, turn: -108, grade: -0.125 },
    { len: 50, grade: -0.15 },
    { len: 90, turn: 62, grade: -0.14 },
    { len: 60, grade: -0.15 },
    // gorge detour (the broken bridge goes straight)
    { len: 84, turn: 50, grade: -0.12, left: 'bank' },
    { len: 56, grade: -0.11 },
    { len: 128, turn: -102, grade: -0.11 },
    { len: 56, grade: -0.12 },
    { len: 84, turn: 52, grade: -0.13, hw: 9.4 },
    { len: 60, grade: -0.16 },
    { len: 95, turn: -66, grade: -0.15, hw: 8.1 },
    { len: 95, turn: 70, grade: -0.15 },
    { len: 60, turn: -10, grade: -0.12 },
    // 3. Glacier: blue ice, canyon jump, crevasses, frozen lake
    { len: 70, grade: -0.18, hw: 11, surf: 'ice', left: 'ice', right: 'ice', section: 'glacier' },
    { len: 62, grade: -0.1 },
    { len: 44, grade: -0.3 },
    { len: 100, grade: -0.24 },
    { len: 100, turn: 34, grade: -0.15 },
    { len: 120, turn: -52, grade: -0.14 },
    { len: 90, turn: 30, grade: -0.12 },
    // lake shore loop (snow around the lake)
    { len: 60, turn: 26, grade: -0.08, surf: 'snow', hw: 8.8, left: 'bank', right: 'bank', section: 'lake' },
    { len: 92, turn: 48, grade: -0.05 },
    { len: 175, turn: -148, grade: -0.05 },
    { len: 92, turn: 66, grade: -0.07 },
    { len: 70, turn: 8, grade: -0.14 },
    // 4. The split: gully (main), ice cave, mine
    { len: 80, grade: -0.15, hw: 12, section: 'split' },
    { len: 92, turn: 58, grade: -0.14, hw: 8.2, left: 'rock', right: 'bank' },
    { len: 62, grade: -0.13, left: 'rock', right: 'rock' },
    { len: 150, turn: -118, grade: -0.12 },
    { len: 62, grade: -0.13 },
    { len: 92, turn: 60, grade: -0.14 },
    { len: 80, grade: -0.14, hw: 9.6, left: 'bank', right: 'bank' },
    // icewall shortcut skips this S
    { len: 76, turn: -58, grade: -0.12, hw: 8.6, left: 'ice', right: 'bank' },
    { len: 110, turn: 104, grade: -0.12, right: 'ice' },
    { len: 76, turn: -48, grade: -0.12 },
    // 5. Frozen waterfall: half-pipe turn into a giant ramp
    { len: 60, grade: -0.13, surf: 'ice', hw: 12, pipe: 0.5, left: 'ice', right: 'ice', section: 'waterfall' },
    { len: 200, turn: 138, grade: -0.12, hw: 13, pipe: 1 },
    { len: 40, grade: -0.12, pipe: 0.35 },
    { len: 62, grade: -0.05, surf: 'snow', pipe: 0 },
    { len: 130, grade: -0.42, left: 'bank', right: 'bank' },
    // 6. Avalanche run: steep, fast, wide
    { len: 150, turn: 24, grade: -0.27, hw: 11.6, section: 'avalanche' },
    { len: 140, turn: -38, grade: -0.25 },
    { len: 150, turn: 34, grade: -0.24 },
    { len: 130, turn: -30, grade: -0.2 },
    // 7. Village
    { len: 100, turn: -46, grade: -0.11, hw: 8, left: 'street', right: 'street', section: 'village' },
    { len: 100, turn: 52, grade: -0.08 },
    { len: 150, turn: -6, grade: -0.06, hw: 8.6 },
    { len: 150, grade: -0.02, hw: 11.5 },
  ],
  ramps: [
    { s0: 500, s1: 515, height: 1.9, kind: 'snow' },                       // forest gate kicker
    { s0: 928, s1: 940, height: 1.5, kind: 'snow', d0: -1, d1: 7 },
    { s0: 1394, s1: 1416, height: 4.2, kind: 'wood', d0: -9.2, d1: -4.6 },   // up to the ski lift cable
    { s0: 1818, s1: 1846, height: 5.6, kind: 'ice' },                      // canyon jump
    { s0: 2278, s1: 2290, height: 1.3, kind: 'snow', d0: 1, d1: 8 },
    { s0: 3344, s1: 3358, height: 1.7, kind: 'snow', d0: -7, d1: 3 },
    { s0: 3992, s1: 4028, height: 8.2, kind: 'ice' },                      // frozen waterfall giant ramp
    { s0: 4372, s1: 4386, height: 1.8, kind: 'snow', d0: -10, d1: -1 },
    { s0: 4652, s1: 4666, height: 1.8, kind: 'snow', d0: 0, d1: 9 },
    { s0: 4956, s1: 4968, height: 1.5, kind: 'wood', d0: -4, d1: 4 },
  ],
  gaps: [
    { id: 'canyon', s0: 1847, s1: 1883, open: true, kind: 'canyon' },
    { id: 'crev1', s0: 2022, s1: 2029, d0: -20, d1: -2.5, open: true, kind: 'crevasse' },
    { id: 'crev2', s0: 2104, s1: 2111, d0: 3.5, d1: 20, open: true, kind: 'crevasse' },
    { id: 'crev3', s0: 2182, s1: 2189, d0: -20, d1: -3, open: true, kind: 'crevasse' },
  ],
  patches: [
    { s0: 716, s1: 742, d0: 2.5, d1: 10, surf: 'powder' },
    { s0: 1202, s1: 1227, d0: 3, d1: 10, surf: 'powder' },
    { s0: 1546, s1: 1570, d0: -10, d1: -3.5, surf: 'powder' },
    { s0: 2456, s1: 2546, d0: 4.5, d1: 11, surf: 'ice' },
    { s0: 3063, s1: 3118, d0: -10, d1: -4, surf: 'ice' },
    { s0: 4252, s1: 4292, d0: 5, d1: 14, surf: 'powder' },
  ],
  obstacles: [
    { s: 604, d: -6.8, r: 0.9, kind: 'tree' },
    { s: 806, d: 7.2, r: 0.9, kind: 'tree' },
    { s: 1016, d: 8.4, r: 1.0, kind: 'tree' },
    { s: 1590, d: 7.4, r: 0.9, kind: 'tree' },
    { s: 1992, d: 6.5, r: 1.6, kind: 'ice' },
    { s: 3008, d: 5.6, r: 1.5, kind: 'rock' },
    { s: 4214, d: -4.5, r: 1.7, kind: 'rock' },
    { s: 4288, d: 5.5, r: 1.9, kind: 'rock' },
    { s: 4350, d: -8.5, r: 1.6, kind: 'rock' },
    { s: 4444, d: 3.0, r: 1.8, kind: 'rock' },
    { s: 4512, d: -5.0, r: 1.7, kind: 'rock' },
    { s: 4592, d: 7.0, r: 1.8, kind: 'rock' },
  ],
  crates: [
    { s: 330, ds: [-6, -2, 2, 6] }, { s: 690, ds: [-5, -1.7, 1.7, 5] }, { s: 910, ds: [-5, -1.7, 1.7, 5] },
    { s: 1174, ds: [-5, -1.7, 1.7, 5] }, { s: 1486, ds: [-4.5, 0, 4.5] }, { s: 1746, ds: [-7, -2.4, 2.4, 7] },
    { s: 2146, ds: [-6, -2, 2, 6] }, { s: 2506, ds: [-5, -1.7, 1.7, 5] }, { s: 2756, ds: [-5, -1.7, 1.7, 5] },
    { s: 3054, ds: [-5, -1.7, 1.7, 5] }, { s: 3322, ds: [-6, -2, 2, 6] }, { s: 3664, ds: [-6, -2, 2, 6] },
    { s: 4202, ds: [1, 4.5, 8] }, { s: 4542, ds: [-1, 3, 7] }, { s: 4812, ds: [-5, -1.7, 1.7, 5] },
  ],
  sides: [
    {
      id: 'bridge', name: 'Broken bridge', entry: 'fork', look: 'bridge', edge: 'bank', surf: 'snow', hw: 4.6, difficulty: 0.7,
      points: [{ main: 962, d: -5 }, { main: 986, d: -5.4 }, { main: 1006, d: -8 }, { u: 0.12, off: 0 }, { u: 0.5, off: 0, y: 1.5 }, { u: 0.88, off: 0, y: 0 }, { main: 1398, d: -7.5 }, { main: 1420, d: -5.2 }, { main: 1448, d: -4 }],
      ramps: [{ s0: 168, s1: 180, height: 1.35, kind: 'wood' }],
      gaps: [{ id: 'bridgegap', s0: 181, s1: 205, open: true, kind: 'bridge' }],
      patches: [{ s0: 118, s1: 262, d0: -9, d1: 9, surf: 'wood' }],
      widths: [{ s0: 112, s1: 268, hw: 3.6 }],
      crates: [{ s: 100, ds: [-1.6, 1.6] }],
    },
    {
      id: 'cable', name: 'Ski lift cable', entry: 'cable', look: 'cable', edge: 'none', surf: 'rail', hw: 1.2, difficulty: 0.55, flow: 1.05,
      points: [{ main: 1416, d: -6.9, dy: 4.4 }, { main: 1432, d: -7, dy: 5.4 }, { u: 0.5, off: 0, y: 3.5 }, { main: 1686, d: 0, dy: 6.2 }, { main: 1702, d: 0, dy: 5.4 }],
    },
    {
      id: 'lake', name: 'Frozen lake', entry: 'fork', look: 'lake', edge: 'bank', surf: 'ice', hw: 9, difficulty: 0.3, flow: 0.96,
      points: [{ main: 2302, d: -5 }, { main: 2332, d: -7 }, { main: 2358, d: -13 }, { u: 0.3, off: 9 }, { u: 0.62, off: 14 }, { main: 2672, d: -13 }, { main: 2702, d: -7 }, { main: 2738, d: -4 }],
      gaps: [{ id: 'hole1', s0: 134, s1: 152, d0: -5, d1: 2.5, open: false, kind: 'lake' }, { id: 'hole2', s0: 178, s1: 194, d0: -1, d1: 5.5, open: false, kind: 'lake' }],
      crates: [{ s: 165, ds: [-4, 0, 4] }],
    },
    {
      id: 'cave', name: 'Ice cave', entry: 'fork', look: 'cave', edge: 'tunnel', surf: 'ice', hw: 4.4, difficulty: 0.55, flow: 0.74,
      points: [{ main: 2822, d: -3.5 }, { main: 2848, d: -4.5 }, { main: 2874, d: -8 }, { u: 0.2, off: 10 }, { u: 0.46, off: -22 }, { u: 0.74, off: 14 }, { main: 3220, d: -10 }, { main: 3246, d: -5 }, { main: 3275, d: -3.5 }],
      crates: [{ s: 204, ds: [-1.6, 1.6] }],
      ramps: [{ s0: 236, s1: 246, height: 1.2, kind: 'ice' }],
    },
    {
      id: 'mine', name: 'Abandoned mine', entry: 'fork', look: 'mine', edge: 'tunnel', surf: 'rock', hw: 3.6, difficulty: 0.8, flow: 0.9,
      points: [{ main: 2806, d: -9.5 }, { main: 2832, d: -10.5 }, { main: 2854, d: -15 }, { u: 0.14, off: -26 }, { u: 0.36, off: -58 }, { u: 0.56, off: -34, y: -2 }, { u: 0.78, off: -46, y: -2 }, { main: 3283, d: -13 }, { main: 3308, d: -7 }, { main: 3342, d: -5 }],
      rail: [84, 338],
      ramps: [{ s0: 206, s1: 218, height: 1.5, kind: 'wood' }],
      gaps: [{ id: 'minegap', s0: 219, s1: 231, open: true, kind: 'mine' }],
      crates: [{ s: 66, ds: [0] }],
    },
    {
      id: 'icewall', name: 'Cracked ice wall', entry: 'fork', look: 'icewall', edge: 'ice', surf: 'ice', hw: 4.6, difficulty: 0.2, closed: true, flow: 1.16,
      ramps: [{ s0: 120, s1: 131, height: 1.4, kind: 'ice' }], crates: [{ s: 84, ds: [-1.6, 1.6] }],
      points: [{ main: 3400, d: 5 }, { main: 3426, d: 6.5 }, { main: 3448, d: 13 }, { u: 0.3, off: 0 }, { u: 0.7, off: 0 }, { main: 3606, d: 13 }, { main: 3628, d: 7 }, { main: 3652, d: 5 }],
    },
  ],
  events: [
    { id: 'slab1', kind: 'slab', route: 'main', s: 1316, d: 4.2, r: 3.4, at: 1198 },
    { id: 'slab2', kind: 'slab', route: 'main', s: 3169, d: -4.0, r: 3.4, at: 3049 },
    { id: 'slab3', kind: 'slab', route: 'main', s: 4347, d: 2.5, r: 3.8, at: 4202 },
    { id: 'ic1', kind: 'icicles', route: 'cave', s: 150, d: -1.6 },
    { id: 'ic2', kind: 'icicles', route: 'cave', s: 178, d: 1.7 },
    { id: 'ic3', kind: 'icicles', route: 'cave', s: 226, d: -0.6 },
    { id: 'ic4', kind: 'icicles', route: 'cave', s: 268, d: 1.4 },
  ],
  avalanche: [4032, 4752],
};
PEAK.finish = PEAK.main.reduce((a, g) => a + g.len, 0) - 150;
export const TRACKS: TrackDef[] = [PEAK];
export const trackDef = (id: string): TrackDef => TRACKS.find(t => t.id === id) ?? PEAK;

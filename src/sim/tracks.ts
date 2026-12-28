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
    { len: 18, grade: -0.14, hw: 8.1, section: 'forest' }, { len: 74, turn: 78, grade: -0.14 }, { len: 18, grade: -0.14 },
    { len: 46, grade: -0.15 },
    { len: 28, grade: -0.125 }, { len: 70, turn: -108, grade: -0.125 }, { len: 27, grade: -0.125 },   // hairpin: only a drift gets round it cleanly
    { len: 50, grade: -0.15 },
    { len: 90, turn: 62, grade: -0.14 },
    { len: 60, grade: -0.15 },
    // gorge detour (the broken bridge goes straight)
    { len: 84, turn: 50, grade: -0.12, left: 'bank' },
    { len: 56, grade: -0.11 },
    { len: 38, grade: -0.11 }, { len: 52, turn: -102, grade: -0.11 }, { len: 38, grade: -0.11 },   // the tightest hairpin, at the bottom of the gorge
    { len: 56, grade: -0.12 },
    { len: 84, turn: 52, grade: -0.13, hw: 9.4 },
    { len: 60, grade: -0.16 },
    { len: 95, turn: -66, grade: -0.15, hw: 8.1 },
    { len: 20, grade: -0.15 }, { len: 54, turn: 70, grade: -0.15 }, { len: 21, grade: -0.15 },   // tight enough that a drift pays off
    { len: 60, turn: -10, grade: -0.12 },
    // 3. Glacier: blue ice, canyon jump, crevasses, frozen lake
    { len: 70, grade: -0.18, hw: 11, surf: 'ice', left: 'ice', right: 'ice', section: 'glacier' },
    { len: 62, grade: -0.1 },
    { len: 44, grade: -0.3 },
    { len: 100, grade: -0.24 },
    { len: 100, turn: 44, grade: -0.15 },
    { len: 26, grade: -0.14, hw: 9.6 }, { len: 66, turn: -84, grade: -0.14 }, { len: 28, grade: -0.14 },   // the bend between the ice walls: one long slide on blue ice
    { len: 90, turn: 52, grade: -0.12, hw: 10.4 },
    // lake shore loop (snow around the lake)
    { len: 60, turn: 26, grade: -0.08, surf: 'snow', hw: 8.8, left: 'bank', right: 'bank', section: 'lake' },
    { len: 92, turn: 48, grade: -0.05 },
    { len: 33, grade: -0.05 }, { len: 48, turn: -88, grade: -0.05 }, { len: 62, turn: -60, grade: -0.05 }, { len: 32, grade: -0.05 },   // round the head of the lake: tight at first, then it opens
    { len: 92, turn: 66, grade: -0.07 },
    { len: 70, turn: 8, grade: -0.14 },
    // 4. The split: gully (main), ice cave, mine
    { len: 80, grade: -0.15, hw: 12, section: 'split' },
    { len: 92, turn: 58, grade: -0.14, hw: 8.2, left: 'rock', right: 'bank' },
    { len: 62, grade: -0.13, left: 'rock', right: 'rock' },
    { len: 36, grade: -0.12 }, { len: 78, turn: -118, grade: -0.12 }, { len: 36, grade: -0.12 },   // hairpin between the rocks
    { len: 62, grade: -0.13 },
    { len: 92, turn: 60, grade: -0.14 },
    { len: 80, grade: -0.14, hw: 9.6, left: 'bank', right: 'bank' },
    // icewall shortcut skips this S
    { len: 76, turn: -58, grade: -0.12, hw: 8.6, left: 'ice', right: 'bank' },
    { len: 17, grade: -0.12, right: 'ice' }, { len: 76, turn: 104, grade: -0.12 }, { len: 17, grade: -0.12 },   // wide and fast
    { len: 76, turn: -48, grade: -0.12 },
    // 5. Frozen waterfall: half-pipe turn into a giant ramp
    { len: 60, grade: -0.13, surf: 'ice', hw: 12, pipe: 0.5, left: 'ice', right: 'ice', section: 'waterfall' },
    { len: 200, turn: 138, grade: -0.12, hw: 13, pipe: 1 },
    { len: 40, grade: -0.12, pipe: 0.35 },
    { len: 62, grade: -0.05, surf: 'snow', pipe: 0 },
    { len: 130, grade: -0.42, left: 'bank', right: 'bank' },
    // 6. Avalanche run: steep, fast, wide
    { len: 40, grade: -0.27, hw: 11.6, section: 'avalanche' }, { len: 84, turn: 74, grade: -0.27 }, { len: 26, grade: -0.27 },   // at full speed this is a drift, with the avalanche right behind
    { len: 140, turn: -96, grade: -0.25 },
    { len: 150, turn: 64, grade: -0.24 },
    { len: 130, turn: -52, grade: -0.2 },
    // 7. Village
    { len: 100, turn: -46, grade: -0.11, hw: 8, left: 'street', right: 'street', section: 'village' },
    { len: 40, turn: 1, grade: -0.09 }, { len: 52, turn: 52, grade: -0.09 }, { len: 8, turn: -1, grade: -0.08 },   // one last real drift between the houses
    { len: 150, turn: -6, grade: -0.06, hw: 8.6 },
    { len: 150, grade: -0.02, hw: 11.5 },
  ],
  // a hollow giant of a tree over the road, and the avalanche gallery
  sheds: [{ s0: 1094, s1: 1124, hw: 6.6, prop: 'hollow_log' }, { s0: 4456, s1: 4500, hw: 8.8 }],
  marks: [{ prop: 'frozen_ship', s: 2462, d: -37, turn: -1.29, scale: 1.4, pad: [30, -2.7], bay: true }, { prop: 'mine_trestle', s: 3000, d: 0, over: true, lamps: 4.6 }, { prop: 'rock_arch', s: 3143, d: 0, over: true }, { prop: 'plane_wreck', s: 3264, d: -17.5, turn: -0.95, scale: 1.4, pad: [8, 7.5] }, { prop: 'cabin_b', s: 3394, d: 21, turn: -1.9, scale: 1.0, pad: [8, 5], fans: 6 }, { prop: 'ice_arch', s: 3652, d: -1.5, over: true, scale: 1.34, dy: -1.2 },
    // one for every big bend, on its outer side, looking at whoever comes down the straight
    { prop: 'totem', s: 728, d: 19, turn: 1.95, scale: 1.55, pad: [8, 6.6] }, { prop: 'snow_capy', s: 1195, d: 19, turn: 1.95, scale: 1.7, pad: [9, 6] }, { prop: 'ice_capy', s: 2143, d: 20, turn: 1.8, scale: 1.9, pad: [11, 6] }, { prop: 'station', s: 3532, d: -21, turn: -2.4, scale: 1.35, pad: [11, 7.5] }],
  narrows: [{ s0: 1040, s1: 1086, hw: 5.8 }, { s0: 2972, s1: 3014, hw: 6.2 }, { s0: 3250, s1: 3300, hw: 6 }],
  rolls: [
    { s0: 236, s1: 344, amp: 0.09 }, { s0: 350, s1: 470, amp: 0.13 },
    { s0: 540, s1: 636, amp: 0.14 }, { s0: 664, s1: 756, amp: 0.13 }, { s0: 758, s1: 844, amp: 0.14 }, { s0: 866, s1: 926, amp: 0.1 },
    { s0: 1012, s1: 1092, amp: 0.13 }, { s0: 1124, s1: 1246, amp: 0.15 }, { s0: 1250, s1: 1376, amp: 0.15 },
    { s0: 1454, s1: 1562, amp: -0.13 }, { s0: 1562, s1: 1682, amp: -0.13 },
    { s0: 1916, s1: 2016, amp: 0.12 }, { s0: 2034, s1: 2100, amp: 0.08 }, { s0: 2114, s1: 2178, amp: 0.09 }, { s0: 2194, s1: 2274, amp: 0.12 },
    { s0: 2424, s1: 2512, amp: 0.08 }, { s0: 2514, s1: 2600, amp: 0.08 },
    { s0: 2884, s1: 2996, amp: 0.16 }, { s0: 3000, s1: 3126, amp: 0.16 }, { s0: 3150, s1: 3216, amp: 0.1 },
    { s0: 3456, s1: 3552, amp: 0.14 }, { s0: 3662, s1: 3752, amp: 0.12 },
    { s0: 4196, s1: 4288, amp: 0.12 }, { s0: 4290, s1: 4368, amp: 0.12 }, { s0: 4412, s1: 4530, amp: 0.18 }, { s0: 4532, s1: 4648, amp: 0.17 }, { s0: 4684, s1: 4790, amp: 0.13 },
    { s0: 4872, s1: 4950, amp: 0.05 },
  ],
  ramps: [
    { s0: 500, s1: 515, height: 1.9, kind: 'snow' },                       // forest gate kicker
    { s0: 640, s1: 652, height: 1.5, kind: 'snow', d0: 1, d1: 8 }, { s0: 698, s1: 710, height: 1.6, kind: 'snow', d0: -2, d1: 5.5 },   // a double: land, line up, jump again
    { s0: 848, s1: 860, height: 1.4, kind: 'snow', d0: -8, d1: -1 },
    { s0: 926, s1: 942, height: 2.8, kind: 'snow', d0: 2.4, d1: 7.4 },    // tall and narrow, off the quick line: long air for a precise driver
    { s0: 1096, s1: 1108, height: 1.5, kind: 'snow', d0: 0, d1: 8 },
    { s0: 1394, s1: 1416, height: 4.2, kind: 'wood', d0: -9.2, d1: -4.6 },   // up to the ski lift cable
    { s0: 1818, s1: 1846, height: 5.6, kind: 'ice' },                      // canyon jump
    { s0: 2278, s1: 2290, height: 1.3, kind: 'snow', d0: 1, d1: 8 },
    { s0: 2404, s1: 2416, height: 1.4, kind: 'snow', d0: -3, d1: 5 },
    { s0: 2604, s1: 2616, height: 1.5, kind: 'snow', d0: 0, d1: 8 },
    { s0: 3158, s1: 3170, height: 1.5, kind: 'snow', d0: 1, d1: 8 },
    { s0: 3344, s1: 3358, height: 1.7, kind: 'snow', d0: -7, d1: 3 },
    { s0: 3590, s1: 3602, height: 1.4, kind: 'snow', d0: -8, d1: -1 },
    { s0: 3762, s1: 3776, height: 1.7, kind: 'snow', d0: -4, d1: 4 },
    { s0: 3992, s1: 4028, height: 8.2, kind: 'ice' },                      // frozen waterfall giant ramp
    { s0: 4366, s1: 4386, height: 3.6, kind: 'snow', d0: -10, d1: 1 },    // the big one, with the avalanche right behind
    { s0: 4654, s1: 4666, height: 1.1, kind: 'snow', d0: -9.4, d1: -1.6 }, { s0: 4648, s1: 4666, height: 2.7, kind: 'snow', d0: 1.6, d1: 9.4 },   // side by side: a small one and a big one
    { s0: 4834, s1: 4846, height: 1.4, kind: 'wood', d0: -8, d1: -2 },
    { s0: 4950, s1: 4968, height: 2.7, kind: 'wood', d0: -4.4, d1: 4.4 },   // show jump in front of the crowd
  ],
  gaps: [
    { id: 'canyon', s0: 1847, s1: 1883, open: true, kind: 'canyon' },
    { id: 'crev1', s0: 2022, s1: 2029, d0: -20, d1: -2.5, open: true, kind: 'crevasse' },
    { id: 'crev2', s0: 2078, s1: 2085, d0: 3.5, d1: 20, open: true, kind: 'crevasse' },
    { id: 'crev3', s0: 2182, s1: 2189, d0: -20, d1: -3, open: true, kind: 'crevasse' },
  ],
  patches: [
    { s0: 712, s1: 750, d0: 4.5, d1: 11, surf: 'powder' },
    { s0: 1184, s1: 1222, d0: 4.5, d1: 11, surf: 'powder' },
    { s0: 1546, s1: 1570, d0: -10, d1: -3.5, surf: 'powder' },
    { s0: 2500, s1: 2586, d0: 4.5, d1: 11, surf: 'ice' },
    { s0: 3076, s1: 3124, d0: -10, d1: -4.5, surf: 'ice' },
    { s0: 4252, s1: 4292, d0: 5, d1: 14, surf: 'powder' },
  ],
  obstacles: [
    { s: 604, d: -6.8, r: 0.9, kind: 'tree' },
    { s: 812, d: 5.8, r: 1.5, kind: 'rock' },
    { s: 838, d: -7.4, r: 0.9, kind: 'tree' },
    { s: 880, d: -4.6, r: 0.9, kind: 'tree' }, { s: 896, d: 3.2, r: 0.9, kind: 'tree' },
    { s: 1016, d: 8.4, r: 1.0, kind: 'tree' },
    { s: 1260, d: 4.4, r: 1.7, kind: 'rock' }, { s: 1292, d: -3.0, r: 1.5, kind: 'rock' },
    { s: 1596, d: -6.6, r: 0.9, kind: 'tree' },
    // slalom between blocks that broke off the glacier
    { s: 1950, d: -3.2, r: 1.5, kind: 'ice' }, { s: 1970, d: 3.4, r: 1.7, kind: 'ice' }, { s: 1992, d: -4.4, r: 1.6, kind: 'ice' },
    { s: 2052, d: 1.6, r: 1.7, kind: 'ice' },
    { s: 2636, d: -3.0, r: 1.5, kind: 'ice' },
    { s: 3190, d: 4.6, r: 1.5, kind: 'rock' },
    { s: 3478, d: 1.5, r: 1.6, kind: 'ice' },
    { s: 3872, d: 0.5, r: 1.6, kind: 'ice' },
    // rocks swept onto the avalanche run
    { s: 4206, d: -5.5, r: 1.7, kind: 'rock' }, { s: 4240, d: 8.6, r: 1.6, kind: 'rock' },
    { s: 4288, d: 5.5, r: 1.9, kind: 'rock' },
    { s: 4350, d: -8.5, r: 1.6, kind: 'rock' },
    { s: 4418, d: 7.6, r: 1.8, kind: 'rock' },
    { s: 4524, d: -6.0, r: 1.7, kind: 'rock' }, { s: 4552, d: -0.5, r: 1.6, kind: 'rock' }, { s: 4580, d: 6.0, r: 1.8, kind: 'rock' },
    { s: 4632, d: -4.0, r: 1.6, kind: 'rock' },
    // straw bales in the village street: soft, but in the way
    { s: 4776, d: -3.4, r: 1.15, kind: 'hay', h: 1.7 }, { s: 4798, d: 3.6, r: 1.15, kind: 'hay', h: 1.7 }, { s: 4850, d: 5.4, r: 1.15, kind: 'hay', h: 1.7 },
    { s: 4904, d: -6.4, r: 1.15, kind: 'hay', h: 1.7 }, { s: 4918, d: -6.6, r: 1.15, kind: 'hay', h: 1.7 }, { s: 5000, d: -6.0, r: 1.15, kind: 'hay', h: 1.7 }, { s: 5000, d: 6.0, r: 1.15, kind: 'hay', h: 1.7 },
  ],
  crates: [
    { s: 330, ds: [-6, -2, 2, 6] }, { s: 690, ds: [-5, -1.7, 1.7, 5] }, { s: 910, ds: [-5, -1.7, 1.7, 5] },
    { s: 1140, ds: [-5, -1.7, 1.7, 5] }, { s: 1486, ds: [-4.5, 0, 4.5] }, { s: 1746, ds: [-7, -2.4, 2.4, 7] },
    { s: 2222, ds: [-6, -2, 2, 6] }, { s: 2474, ds: [-5, -1.7, 1.7, 5] }, { s: 2756, ds: [-7, -4.4, -1.8] },
    { s: 3042, ds: [-5, -1.7, 1.7, 5] }, { s: 3322, ds: [-6, -2, 2, 6] }, { s: 3664, ds: [-6, -2, 2, 6] },
    { s: 4262, ds: [-5, -1.5, 2] }, { s: 4606, ds: [-4, 0, 4] }, { s: 4812, ds: [-5, -1.7, 1.7, 5] },
  ],
  sides: [
    {
      id: 'bridge', name: 'Broken bridge', entry: 'fork', look: 'bridge', edge: 'bank', surf: 'snow', hw: 4.6, difficulty: 0.7, flow: 0.915,
      points: [{ main: 962, d: -5 }, { main: 986, d: -5.4 }, { main: 1006, d: -8 }, { u: 0.12, off: 0 }, { u: 0.5, off: 0, y: 1.5 }, { u: 0.88, off: 0, y: 0 }, { main: 1398, d: -7.5 }, { main: 1420, d: -5.2 }, { main: 1448, d: -4 }],
      ramps: [{ s0: 168, s1: 180, height: 1.35, kind: 'wood' }],
      gaps: [{ id: 'bridgegap', s0: 181, s1: 205, open: true, kind: 'bridge' }],
      patches: [{ s0: 118, s1: 262, d0: -9, d1: 9, surf: 'wood' }],
      widths: [{ s0: 112, s1: 268, hw: 3.6 }],
      crates: [{ s: 100, ds: [-1.6, 1.6] }],
    },
    {
      id: 'cable', name: 'Ski lift cable', entry: 'cable', look: 'cable', edge: 'none', surf: 'rail', hw: 1.2, difficulty: 0.55, flow: 1.066,
      points: [{ main: 1416, d: -6.9, dy: 4.4 }, { main: 1432, d: -7, dy: 5.4 }, { u: 0.5, off: 0, y: 3.5 }, { main: 1686, d: 0, dy: 6.2 }, { main: 1702, d: 0, dy: 5.4 }],
    },
    {
      id: 'lake', name: 'Frozen lake', entry: 'fork', look: 'lake', edge: 'bank', surf: 'ice', hw: 9, difficulty: 0.3, flow: 0.905,
      points: [{ main: 2302, d: -5 }, { main: 2332, d: -7 }, { main: 2358, d: -13 }, { u: 0.3, off: 9 }, { u: 0.62, off: 14 }, { main: 2672, d: -13 }, { main: 2702, d: -7 }, { main: 2738, d: -4 }],
      gaps: [{ id: 'hole1', s0: 134, s1: 152, d0: -5, d1: 2.5, open: false, kind: 'lake' }, { id: 'hole2', s0: 178, s1: 194, d0: -1, d1: 5.5, open: false, kind: 'lake' }],
      crates: [{ s: 165, ds: [-4, 0, 4] }],
    },
    {
      id: 'cave', name: 'Ice cave', entry: 'fork', look: 'cave', edge: 'tunnel', surf: 'ice', hw: 4.4, difficulty: 0.55, flow: 0.91,
      points: [{ main: 2822, d: -3.5 }, { main: 2848, d: -4.5 }, { main: 2874, d: -8 }, { u: 0.177, off: -62.4 }, { u: 0.369, off: -66.2 }, { u: 0.49, off: -33.6 }, { u: 0.556, off: 35.2 }, { u: 0.754, off: 51 }, { main: 3220, d: -10 }, { main: 3246, d: -5 }, { main: 3275, d: -3.5 }],
      crates: [{ s: 152, ds: [-1.6, 1.6] }],
      ramps: [{ s0: 230, s1: 240, height: 1.2, kind: 'ice' }],
    },
    {
      id: 'mine', name: 'Abandoned mine', entry: 'fork', look: 'mine', edge: 'tunnel', surf: 'rock', hw: 3.6, difficulty: 0.8, flow: 0.855,
      points: [{ main: 2806, d: -9.5 }, { main: 2832, d: -10.5 }, { main: 2854, d: -15 }, { u: 0.079, off: -37.5 }, { u: 0.291, off: -85.2 }, { u: 0.609, off: -33.3, y: -2 }, { u: 0.813, off: -45, y: -2 }, { main: 3283, d: -13 }, { main: 3308, d: -7 }, { main: 3342, d: -5 }],
      rail: [84, 370], patches: [{ s0: 0, s1: 78, d0: -9, d1: 9, surf: 'snow' }, { s0: 392, s1: 460, d0: -9, d1: 9, surf: 'snow' }],   // snow outside, stone only inside the mountain
      ramps: [{ s0: 206, s1: 218, height: 1.5, kind: 'wood' }],
      gaps: [{ id: 'minegap', s0: 219, s1: 231, open: true, kind: 'mine' }],
      crates: [{ s: 66, ds: [0] }],
    },
    {
      id: 'icewall', name: 'Cracked ice wall', entry: 'fork', look: 'icewall', edge: 'ice', surf: 'ice', hw: 4.6, difficulty: 0.2, closed: true, flow: 1.20,
      ramps: [{ s0: 120, s1: 131, height: 1.4, kind: 'ice' }], crates: [{ s: 84, ds: [-1.6, 1.6] }],
      points: [{ main: 3400, d: 5 }, { main: 3426, d: 6.5 }, { main: 3448, d: 13 }, { u: 0.3, off: 0 }, { u: 0.7, off: 0 }, { main: 3606, d: 13 }, { main: 3628, d: 7 }, { main: 3652, d: 5 }],
    },
  ],
  events: [
    { id: 'slab1', kind: 'slab', route: 'main', s: 1316, d: 4.2, r: 3.4, at: 1198 },
    { id: 'slab2', kind: 'slab', route: 'main', s: 3169, d: -4.0, r: 3.4, at: 3049 },
    { id: 'slab3', kind: 'slab', route: 'main', s: 4347, d: 2.5, r: 3.8, at: 4202 },
    { id: 'groomer', kind: 'groomer', route: 'main', s: 2712, d: 3, at: 2440, to: 2862 },
    { id: 'ic1', kind: 'icicles', route: 'cave', s: 96, d: -1.6 },
    { id: 'ic2', kind: 'icicles', route: 'cave', s: 166, d: 1.7 },
    { id: 'ic3', kind: 'icicles', route: 'cave', s: 296, d: -0.6 },
    { id: 'ic4', kind: 'icicles', route: 'cave', s: 348, d: 1.4 },
  ],
  avalanche: [4032, 4752],
};
PEAK.finish = PEAK.main.reduce((a, g) => a + g.len, 0) - 150;
export const TRACKS: TrackDef[] = [PEAK];
export const trackDef = (id: string): TrackDef => TRACKS.find(t => t.id === id) ?? PEAK;

// How much company does the player have? Autopilot as the player, all rivals active. usage: npx tsx tools/company.ts [races=12] [difficulty=normal] [pace of the player=1]
import { Race } from '../src/sim/race'; import { trackDef } from '../src/sim/tracks'; import { CAPYS, SLEDS } from '../src/shared/roster'; import { CHASE, RIVALS, type Difficulty } from '../src/tuning';
// CHASE='{"help":0.05}' tries other numbers without changing the game
Object.assign(CHASE, JSON.parse(process.env.CHASE ?? '{}')); for (const d of ['easy', 'normal', 'hard'] as const) Object.assign(RIVALS[d], JSON.parse(process.env.RIVAL ?? '{}'));
const n = Number(process.argv[2] ?? 12), diff = (process.argv[3] ?? 'normal') as Difficulty, skill = Number(process.argv[4] ?? 1);
let t = 0, seen = 0, pack = 0, ahead = 0, near = 0, alone = 0, longest = 0; const gaps: number[] = []; let first = 0, duel = 0, solo = 0, soloMax = 0, swaps = 0; const margin: number[] = [], places: number[] = [], wins: number[] = [];
for (let i = 0; i < n; i++) {
  const race = new Race({ track: trackDef('peak'), entrants: CAPYS.map((c, k) => ({ capy: c.id, sled: SLEDS[(k + i) % 6].id, player: k === 5 })), difficulty: diff, seed: 300 + i, autopilot: true, playerPace: skill }), me = race.player!; let run = 0, sr = 0, was = 0;
  while (!me.finished && race.time < 300) {
    race.step(); race.events.length = 0; if (race.time < 8) continue; t++;
    const d = race.sleds.filter(s => s !== me && !s.finished).map(s => s.progress - me.progress), a = d.some(x => x > 4 && x < 60), c = d.some(x => Math.abs(x) < 25); pack += d.filter(x => x > 4 && x < 50).length; if (a) ahead++; if (d.some(x => x > 3 && x < 28)) seen++; if (c) near++;
    // in the lead: is anyone in the picture (the camera sits about 6 m behind the player), and how long is nobody?
    const lead = !d.some(x => x > 0), vis = d.some(x => x > -3 && x < 45); if (lead) { gaps.push(-Math.max(...d)); first++; if (vis) duel++; } if (lead && !vis) { solo++; sr++; soloMax = Math.max(soloMax, sr); } else sr = 0; if (was !== (lead ? 1 : 2)) { if (was) swaps++; was = lead ? 1 : 2; }
    if (!a && !c) { alone++; run++; longest = Math.max(longest, run); } else run = 0;
  }
  places.push(me.place); const mine = race.time; let next = 0; while (!next && race.time < 300) { race.step(); if (race.sleds.some(s => s !== me && s.finished)) next = race.time; } if (me.place === 1) margin.push(next - mine);
}
void wins; console.log(`${diff}, player pace ${skill}: rival 3-28 m ahead ${(seen / t * 100).toFixed(0)}%, 4-60 m ahead ${(ahead / t * 100).toFixed(0)}% of the time, within 25 m ${(near / t * 100).toFixed(0)}%, rivals 4-50 m ahead ${(pack / t).toFixed(1)}, nobody near ${(alone / t * 100).toFixed(0)}% (longest ${(longest / 120).toFixed(0)} s), places ${places.sort().join(' ')}`);
console.log(`  leading ${(first / t * 100).toFixed(0)}% of the time, then a rival is in the picture ${(duel / Math.max(1, first) * 100).toFixed(0)}%, longest ride alone in front ${(soloMax / 120).toFixed(0)} s, the lead changes ${(swaps / n).toFixed(1)} times a race`);
gaps.sort((a, b) => a - b); console.log(`  gap to the next one behind while leading: ${[0.1, 0.25, 0.5, 0.75, 0.9].map(q => gaps[Math.floor(gaps.length * q)]?.toFixed(0)).join(' / ')} m (10/25/50/75/90 %)`);
console.log(`  won ${margin.length} of ${n}, by ${(margin.reduce((a, b) => a + b, 0) / Math.max(1, margin.length)).toFixed(1)} s on average, by at most ${Math.max(0, ...margin).toFixed(1)} s; average place ${(places.reduce((a, b) => a + b, 0) / n).toFixed(1)}`);

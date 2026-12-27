// How much company does the player have? Autopilot as the player, all rivals active. usage: npx tsx tools/company.ts [races=12] [difficulty=normal] [pace of the player=1]
import { Race } from '../src/sim/race'; import { trackDef } from '../src/sim/tracks'; import { CAPYS, SLEDS } from '../src/shared/roster'; import type { Difficulty } from '../src/tuning';
const n = Number(process.argv[2] ?? 12), diff = (process.argv[3] ?? 'normal') as Difficulty, skill = Number(process.argv[4] ?? 1);
let t = 0, seen = 0, pack = 0, ahead = 0, near = 0, alone = 0, longest = 0; const places: number[] = [], wins: number[] = [];
for (let i = 0; i < n; i++) {
  const race = new Race({ track: trackDef('peak'), entrants: CAPYS.map((c, k) => ({ capy: c.id, sled: SLEDS[(k + i) % 6].id, player: k === 5 })), difficulty: diff, seed: 300 + i, autopilot: true, playerPace: skill }), me = race.player!; let run = 0;
  while (!me.finished && race.time < 300) {
    race.step(); race.events.length = 0; if (race.time < 8) continue; t++;
    const d = race.sleds.filter(s => s !== me && !s.finished).map(s => s.progress - me.progress), a = d.some(x => x > 4 && x < 60), c = d.some(x => Math.abs(x) < 25); pack += d.filter(x => x > 4 && x < 50).length; if (a) ahead++; if (d.some(x => x > 3 && x < 28)) seen++; if (c) near++;
    if (!a && !c) { alone++; run++; longest = Math.max(longest, run); } else run = 0;
  }
  places.push(me.place);
}
void wins; console.log(`${diff}, player pace ${skill}: rival 3-28 m ahead ${(seen / t * 100).toFixed(0)}%, 4-60 m ahead ${(ahead / t * 100).toFixed(0)}% of the time, within 25 m ${(near / t * 100).toFixed(0)}%, rivals 4-50 m ahead ${(pack / t).toFixed(1)}, nobody near ${(alone / t * 100).toFixed(0)}% (longest ${(longest / 120).toFixed(0)} s), places ${places.sort().join(' ')}`);

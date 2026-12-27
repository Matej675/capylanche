// How crowded is it around the player? usage: npx tsx tools/pack.ts [races]
import { Race } from '../src/sim/race';
import { trackDef } from '../src/sim/tracks';
import { CAPYS, SLEDS } from '../src/shared/roster';
import type { Difficulty } from '../src/tuning';
const N = Number(process.argv[2] ?? 10), def = trackDef('peak');
for (const diff of ['easy', 'normal', 'hard'] as Difficulty[]) {
  let near = 0, visible = 0, n = 0, gap2 = 0, spread = 0, place = 0, time = 0;
  for (let seed = 0; seed < N; seed++) {
    const race = new Race({ track: def, entrants: CAPYS.map((c, i) => ({ capy: c.id, sled: SLEDS[(i + seed) % 6].id, player: i === 0 })) as never, difficulty: diff, seed, autopilot: true }), me = race.sleds[0]; let k = 0;
    while (!race.over && race.time < 300) { race.step(); race.events.length = 0; if (race.time > 5 && !me.finished && ++k % 60 === 0) { n++; for (const s of race.sleds) if (s !== me) { const d = s.progress - me.progress; if (Math.abs(d) < 60) near++; if (d > 0 && d < 110) visible++; } } }
    const t = race.sleds.map(s => s.finishTime).sort((a, b) => a - b); gap2 += t[1] - t[0]; spread += t[7] - t[0]; place += me.place; time += t[0];
  }
  console.log(`${diff}: within 60 m ${(near / n).toFixed(2)}, visible ahead ${(visible / n).toFixed(2)}, winner's lead ${(gap2 / N).toFixed(2)} s, spread ${(spread / N).toFixed(1)} s, place ${(place / N).toFixed(1)}, winner ${(time / N).toFixed(1)} s`);
}

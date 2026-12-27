// How much does each side route gain? Solo runs, same driver, with and without the route. usage: npx tsx tools/routes.ts [track] [difficulty]
import { Race } from '../src/sim/race';
import { trackDef } from '../src/sim/tracks';
import { SLEDS } from '../src/shared/roster';
import type { Difficulty } from '../src/tuning';
const track = process.argv[2] ?? 'peak', diff = (process.argv[3] ?? 'hard') as Difficulty, def = trackDef(track), N = 12;
/** time between two main metres */
function run(route: string | null, seed: number, a: number, b: number, mate: boolean, open: boolean): { t: number; fell: number; took: boolean; line: string } {
  const race = new Race({ track: def, entrants: [{ capy: (['miso', 'yuki', 'tango'] as const)[seed % 3], sled: SLEDS[seed % 6].id }], difficulty: diff, seed, forceRoutes: route ? [route] : [], items: false });
  if (open) { const w = race.track.routes.find(r => r.closed); if (w) { race.mountain.explosion(w.x[w.idx(w.sepS * 0.8)], w.y[w.idx(w.sepS * 0.8)], w.z[w.idx(w.sepS * 0.8)]); } }
  const s = race.sleds[0]; let ta = 0, tb = 0, fell = 0, given = false;
  while (!race.over && race.time < 300) {
    race.step(); if (!ta && s.progress >= a) ta = race.time; if (!tb && s.progress >= b && s.route === race.track.main) tb = race.time;
    if (mate && !given && s.progress > a - 5) { race.giveItem(s, 'mate'); given = true; }
    for (const e of race.events) if (e.type === 'rescue') fell++; race.events.length = 0;
    if (tb) break;
  }
  return { t: tb - ta, fell, took: route ? s.routesTaken.has(route) : true, line: '' };
}
for (const side of def.sides) {
  const p0 = (side.points[0] as { main: number }).main - 40, p1 = (side.points[side.points.length - 1] as { main: number }).main + 60;
  for (const mate of side.id === 'bridge' ? [true, false] : [false]) {
    let g = 0, n = 0, fell = 0, took = 0; const list: string[] = [];
    for (let i = 0; i < N; i++) { const a = run(null, i, p0, p1, mate, false), b = run(side.id, i, p0, p1, mate, !!side.closed); if (b.took) { took++; g += a.t - b.t; n++; fell += b.fell; list.push((a.t - b.t).toFixed(1) + (b.fell ? '*' : '')); } }
    const mid = list.map(q => parseFloat(q)).sort((x, y) => x - y)[Math.floor(list.length / 2)] ?? 0;
    console.log(`${track}/${side.id}${mate ? '+mate' : ''}: gain ${(g / Math.max(1, n)).toFixed(2)}s  middle ${mid.toFixed(1)}s  taken ${took}/${N}  falls ${fell}  [${list.join(' ')}]`);
  }
}

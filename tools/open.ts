// Is there always a way down? usage: npx tsx tools/open.ts [races=24]
// 1. Everything the mountain can do has happened at once: how wide is the free way on the main road, metre by metre?
// 2. Full races on that ruined mountain: does everybody arrive?
import { Race } from '../src/sim/race';
import { trackDef } from '../src/sim/tracks';
import { CAPYS, SLEDS } from '../src/shared/roster';
const N = Number(process.argv[2] ?? 24), BODY = 0.95; let bad = 0;
const ok = (t: string, good: boolean, more = ''): void => { console.log(`  ${good ? 'ok  ' : 'FAIL'} ${t}${more ? '  (' + more + ')' : ''}`); if (!good) bad++; };

/** Bridge down, lake broken, slabs and avalanche debris lying on the road. The ice wall stays shut. */
function ruin(race: Race): void {
  const t = race.track, m = race.mountain, bridge = t.routes.find(r => r.id === 'bridge'), lake = t.routes.find(r => r.id === 'lake');
  if (bridge) { const g = bridge.gaps.find(q => q.id === 'bridgegap')!, i = bridge.idx((g.s0 + g.s1) / 2); m.explosion(bridge.x[i], bridge.y[i], bridge.z[i]); }
  if (lake) for (let k = 0; k < 5; k++) { const i = lake.idx(lake.length / 2); m.explosion(lake.x[i], lake.y[i], lake.z[i]); }
  for (const s of m.slabs) { s.state = 'falling'; s.t = 0; }
}
const make = (seed: number, diff: 'easy' | 'normal' | 'hard'): Race => new Race({ track: trackDef('peak'), entrants: CAPYS.map((c, k) => ({ capy: c.id, sled: SLEDS[(k + seed) % 6].id })), difficulty: diff, seed });

console.log('Worst case on the main road');
{
  const race = make(1, 'normal'); ruin(race); for (let i = 0; i < 2400 && race.mountain.slabs.some(q => q.state !== 'down'); i++) race.step();
  const t = race.track, m = t.main; let least = 99, at = 0; const jumps: string[] = [];
  for (let s = t.start; s < t.finish; s += 0.5) {
    const hw = m.at(m.hw, s); let best = 0, run = 0, full = false;
    for (let d = -hw; d <= hw; d += 0.1) {
      const rock = m.obstacles.some(o => Math.hypot(o.s - s, o.d - d) < o.r + BODY), hole = m.gaps.some(g => g.open && s > g.s0 && s < g.s1 && d > (g.d0 ?? -99) && d < (g.d1 ?? 99));
      if (hole && m.gaps.some(g => g.open && s > g.s0 && s < g.s1 && g.d0 === undefined)) full = true;
      run = rock || (hole && !full) ? 0 : run + 0.1; best = Math.max(best, run);
    }
    if (full) { const g = m.gaps.find(q => s > q.s0 && s < q.s1)!; if (!jumps.includes(g.id)) jumps.push(g.id); }
    if (best < least) { least = best; at = s; }
  }
  ok('all slabs are down, the bridge is broken, the lake is open', m.obstacles.filter(o => o.kind === 'ice' && o.h === 2.4).length >= race.mountain.slabs.filter(s => s.route === m).length && race.mountain.bridgeDown && race.mountain.lakeBroken);
  ok('free way for a sled everywhere', least > 2, `narrowest ${least.toFixed(1)} m wide beside obstacles at metre ${at.toFixed(0)}, sled width already taken off`);
  console.log(`       full-width gaps that every sled jumps from a ramp: ${jumps.join(', ') || 'none'}`);
}
console.log(`${N} races on the ruined mountain`);
{
  let done = 0, all = 0, stuck = 0, canyon = 0, worst = 0;
  for (let i = 0; i < N; i++) {
    const race = make(100 + i, (['easy', 'normal', 'hard'] as const)[i % 3]); ruin(race);
    while (!race.over && race.time < 400) { race.step(); for (const e of race.events) if (e.type === 'rescue' && race.sleds[e.id].route === race.track.main) canyon++; race.events.length = 0; }
    for (const s of race.sleds) { all++; if (s.finished) done++; stuck = Math.max(stuck, s.maxStuck); worst = Math.max(worst, s.finishTime); }
  }
  ok('every racer reaches the village', done === all, `${done} of ${all}, slowest ${worst.toFixed(0)} s`);
  ok('nobody stands still for long', stuck < 3, `longest ${stuck.toFixed(2)} s`);
  console.log(`       rescues on the main road: ${(canyon / all).toFixed(2)} per racer`);
}
console.log(bad ? `${bad} failed` : 'always open: passed'); process.exit(bad ? 1 : 0);

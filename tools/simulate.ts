// Fast races without rendering. usage: npx tsx tools/simulate.ts [n=20] [track=peak] [difficulty=normal] [route,route|-] [solo]
import { Race } from '../src/sim/race';
import { trackDef } from '../src/sim/tracks';
import { CAPYS, SLEDS } from '../src/shared/roster';
import { Rng } from '../src/sim/math';
import type { Difficulty } from '../src/tuning';
const n = Number(process.argv[2] ?? 20), track = process.argv[3] ?? 'peak', diff = (process.argv[4] ?? 'normal') as Difficulty;
const forced = process.argv[5] && process.argv[5] !== '-' ? process.argv[5].split(',') : process.argv[5] === '-' ? [] : null;
const solo = process.argv[6] === 'solo';
const wins: Record<string, number> = {}, times: number[] = [], sledPos: Record<string, number[]> = {}, spreads: number[] = [], ev: Record<string, number> = {}, routes: Record<string, number> = {}, items: Record<string, number> = {}, rescues: Record<string, number> = {};
let maxIdle = 0, maxStuck = 0, unfinished = 0, worst = 0, leads = 0; const capyWins: Record<string, number> = {}; const hitsPer: number[] = [];
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  const rng = new Rng(1000 + i * 7);
  const caps = [...CAPYS].sort(() => rng.next() - 0.5), sl = [...SLEDS];
  const entrants = caps.slice(0, solo ? 1 : 8).map((c, k) => ({ capy: c.id, sled: (sl[(k + i) % 6]).id }));
  const race = new Race({ track: trackDef(track), entrants, difficulty: diff, seed: 50 + i, forceRoutes: forced, items: !solo });
  let hits = 0, lead = -1;
  while (!race.over && race.time < 400) {
    race.step();
    for (const e of race.events) { ev[e.type] = (ev[e.type] ?? 0) + 1; if (e.type === 'hit') hits++; if (e.type === 'route') routes[e.route] = (routes[e.route] ?? 0) + 1; if (e.type === 'itemUse') items[e.item] = (items[e.item] ?? 0) + 1; if (e.type === 'event') ev['event:' + e.event] = (ev['event:' + e.event] ?? 0) + 1;
      if (e.type === 'rescue') { const s = race.sleds[e.id], k = `${s.route.id}@${Math.round(s.p.s / 20) * 20}:${e.reason}`; rescues[k] = (rescues[k] ?? 0) + 1; } }
    race.events.length = 0;
    if (race.leader.index !== lead) { lead = race.leader.index; leads++; }
  }
  const ft = race.sleds.map(s => s.finishTime).filter(Boolean).sort((a, b) => a - b);
  unfinished += race.sleds.filter(s => !s.finished).length; times.push(...ft); spreads.push(ft[ft.length - 1] - ft[0]); worst = Math.max(worst, ft[ft.length - 1]); hitsPer.push(hits / race.sleds.length);
  for (const s of race.sleds) { maxStuck = Math.max(maxStuck, s.maxStuck); maxIdle = Math.max(maxIdle, s.maxIdle); (sledPos[s.sledId] ??= []).push(s.place); if (s.place === 1) { wins[s.sledId] = (wins[s.sledId] ?? 0) + 1; capyWins[s.capyId] = (capyWins[s.capyId] ?? 0) + 1; } }
}
const avg = (a: number[]): string => (a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(2);
console.log(`${n} races ${track} ${diff} ${forced ? 'forced ' + forced.join('+') : ''} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log('time avg', avg(times), 'best', Math.min(...times).toFixed(1), 'worst', worst.toFixed(1), 'spread avg', avg(spreads), 'unfinished', unfinished, 'maxStuck', maxStuck.toFixed(2), 'longest without progress', maxIdle.toFixed(2), 'lead changes/race', (leads / n).toFixed(1), 'hits/racer', avg(hitsPer));
console.log('sled avg place', Object.entries(sledPos).map(([k, v]) => `${k} ${avg(v)} (${wins[k] ?? 0}w)`).join('  '));
console.log('capy wins', JSON.stringify(capyWins));
console.log('events', JSON.stringify(ev)); console.log('routes', JSON.stringify(routes)); console.log('items', JSON.stringify(items)); console.log('rescues', JSON.stringify(rescues));

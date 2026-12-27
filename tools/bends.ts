// Bends, widths and clearances of a course as text. npx tsx tools/bends.ts [track]
import { Track } from '../src/sim/track'; import { trackDef } from '../src/sim/tracks';
const t = new Track(trackDef(process.argv[2] ?? 'peak')), m = t.main; let run: { s0: number; k: number; a: number } | null = null; const out: string[] = [];
for (let s = 0; s < m.length; s += 2) {
  const k = m.at(m.k, s); if (Math.abs(k) > 1 / 70) { if (!run || Math.sign(run.k) !== Math.sign(k)) { if (run) out.push(line(run, s)); run = { s0: s, k, a: 0 }; } if (Math.abs(k) > Math.abs(run.k)) run.k = k; run.a += k * 2; } else if (run) { out.push(line(run, s)); run = null; }
}
function line(r: { s0: number; k: number; a: number }, s: number): string { return `${r.s0}-${s} ${r.k > 0 ? 'right' : 'left '} radius ${(1 / Math.abs(r.k)).toFixed(0)} m, ${Math.abs(r.a * 57.3).toFixed(0)} deg, half width ${m.at(m.hw, (r.s0 + s) / 2).toFixed(1)}, ideal line radius ${lineR(r.s0 - 16, s + 16).toFixed(0)} m`; }
function lineR(a: number, b: number): number { const X = (s: number) => m.at(m.x, s) - m.at(m.fz, s) * m.at(m.line, s), Z = (s: number) => m.at(m.z, s) + m.at(m.fx, s) * m.at(m.line, s); let k = 0; for (let s = a; s < b; s += 2) { const h = 8, y0 = Math.atan2(X(s) - X(s - h), Z(s) - Z(s - h)), y1 = Math.atan2(X(s + h) - X(s), Z(s + h) - Z(s)); const l = Math.hypot(X(s + h) - X(s - h), Z(s + h) - Z(s - h)) / 2; k = Math.max(k, Math.abs(Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0))) / l); } return 1 / k; }
console.log(out.join('\n'));
// closest approach between far-apart parts of all roads
let worst = 1e9, where = '';
for (let i = 0; i < m.length; i += 6) for (let j = i + 90; j < m.length; j += 6) { const d = Math.hypot(m.at(m.x, i) - m.at(m.x, j), m.at(m.z, i) - m.at(m.z, j)) - m.at(m.hw, i) - m.at(m.hw, j); if (d < worst) { worst = d; where = `${i} / ${j}`; } }
console.log(`main road to itself: at least ${worst.toFixed(1)} m apart (${where})`);
for (const r of t.routes.slice(1)) { let w = 1e9, at = ''; for (let i = (r.sepS ?? 0) + 24; i < (r.joinS ?? r.length) - 24; i += 4) for (let j = 0; j < m.length; j += 4) { const d = Math.hypot(r.at(r.x, i) - m.at(m.x, j), r.at(r.z, i) - m.at(m.z, j)) - r.at(r.hw, i) - m.at(m.hw, j); if (d < w) { w = d; at = `${i} / ${j}, height ${(r.at(r.y, i) - m.at(m.y, j)).toFixed(0)}`; } } console.log(`${r.id}: length ${r.length.toFixed(0)}, main part ${(r.forkS1 ? r.mergeS0 - r.forkS1 : 0).toFixed(0)}, ${w.toFixed(1)} m from the main road (${at})`); }

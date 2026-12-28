import { Battle } from '../battle.ts';
import { CAST, LEVELS } from '../powers.ts';
import { arenas, supportsMap } from '../maps.ts';
import { rules } from '../freight.ts';
const [runs = 24, first = 0, level = 1] = process.argv.slice(2).map(Number);
if (!Number.isSafeInteger(runs) || runs < 1 || !Number.isSafeInteger(first) || first < 0 || !LEVELS[level])
  throw Error('参数错误');
const stats = {
  runs,
  first,
  level,
  wins: [0, 0, 0],
  attempts: 0,
  thefts: 0,
  sales: 0,
  scans: 0,
  launches: 0,
  timeouts: 0,
  seconds: 0,
  scores: [0, 0, 0],
};
const maps = [...arenas.keys()].filter(id => supportsMap('freight', id));
for (let i = first; i < first + runs; i++) {
  let seed = Math.imul(i + 20271, 30341) >>> 0;
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const b = new Battle(CAST[i % CAST.length].p, level, () => {}, CAST, {
    mode: 'freight',
    online: true,
    firstSide: i % 3,
    map: maps[i % maps.length],
  });
  for (const f of b.fighters) f.human = false;
  for (let t = 0; t < (rules.seconds + 100) * 60 && !b.rank; t++) b.step(1 / 60);
  if (b.winner == null) throw Error('未结算 ' + i + ' ' + JSON.stringify(b.score));
  stats.wins[b.winner]++;
  stats.seconds += Math.round(b.time);
  stats.launches += b.freight!.launches;
  stats.timeouts += Number(!b.timer);
  for (const a of b.freight!.people)
    for (const k of ['attempts', 'thefts', 'scans', 'sales'] as const) stats[k] += a[k];
  b.score.forEach((n, j) => (stats.scores[j] += n));
}
console.log(JSON.stringify(stats));

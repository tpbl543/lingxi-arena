// 固定种子自动对战。用同一套 AI 比较技能，不引入真人操作水平的差异。
import { Battle } from '../battle.ts';
import { controls, initialClock } from '../lockstep/timeline.ts';
import { capacity } from '../protocol.ts';
import { createGame, hz, stepGame } from '../simulation/kernel.ts';
import { POWERS, CAST, LEVELS } from '../powers.ts';
import { arenas, supportsMap } from '../maps.ts';
import { isMode } from '../modes.ts';
import { undercover } from '../undercover.ts';
const mode = process.argv[2] || 'solo';
const duel = mode === 'duel';
const team = ['bomb', 'tower', 'city', 'dispatch', 'gift'].includes(mode);
const runs = Number(process.argv[3] ?? (duel ? 9 : 80));
const level = Number(process.argv[4] ?? 1);
if (
  (!duel && !team && !['solo', 'free', 'spy'].includes(mode)) ||
  !Number.isSafeInteger(runs) ||
  runs < 1 ||
  !Number.isInteger(level) ||
  !LEVELS[level]
) {
  console.error('用法  npm run balance -- solo|free|duel|bomb|tower|spy|city|dispatch|gift [局数或轮数] [难度 4 入门、0 新手、1 普通、2 困难、3 极限]');
  process.exit(1);
}
const format = isMode(mode) ? mode : 'solo';
const maps = [...arenas.keys()].filter(id => supportsMap(format, id));
const results = POWERS.map((p, i) => ({ name: CAST.find(c => c.p === i)?.alias ?? p.name, games: 0, wins: 0, dmg: 0, kills: 0 }));
const sides = new Map<number, number[]>();
let duration = 0,
  games = 0,
  draws = 0,
  ties = 0;
function seed(i: number) {
  // 沿用原模拟器第一次抽取的开局种子，不替换进程的 Math.random。
  return (Math.imul((i + 10009) * 11471, 1664525) + 1013904223) >>> 0;
}
// 卧底模式中 team 是席位号。每局按阵营记一次胜负，避免人数多的一方被重复计权。
function spyTrials() {
  const sizes = process.argv[5] ? [Number(process.argv[5])] : undercover.sizes;
  const first = Number(process.argv[6] ?? 0);
  if (sizes.some((n) => !undercover.sizes.includes(n)) || !Number.isSafeInteger(first + runs) || first < 0) {
    console.error('用法  npm run balance -- spy [每种人数局数] [难度 0–4] [人数 5–10] [起始局号]');
    process.exit(1);
  }
  for (const size of sizes) {
    let wins = 0;
    const reasons: Record<string, number> = {};
    for (let i = first; i < first + runs; i++) {
      const b = new Battle(CAST[i % CAST.length].p, level, () => {}, CAST, {
        seed: seed(i + size * 1000),
        mode: 'spy',
        size,
        online: true,
        map: maps[i % maps.length],
      });
      for (const f of b.fighters) f.human = false;
      for (let tick = 0; tick < 900 * 60 && !b.rank; tick++) b.step(1 / 60);
      if (!b.rank || b.winner == null) throw Error(`${size} 人第 ${i} 局未结算`);
      wins += Number(b.winner === 1);
      reasons[b.reason] = (reasons[b.reason] ?? 0) + 1;
    }
    const pct = ((100 * wins) / runs).toFixed(1);
    console.log(`${LEVELS[level].name} ${size} 人 ${runs} 局，卧底胜 ${wins}，快递员胜 ${runs - wins}，卧底胜率 ${pct}%`, reasons);
  }
}
function trial(i: number, role?: number, other?: number) {
  const p = role ?? (mode === 'free' ? i % 18 : CAST[i % CAST.length].p);
  // 同一张地图轮流跑 5v5 和 3v3，避免人数与地图奇偶绑定。
  const size = duel ? 2 : mode === 'gift' ? 4 : team && i % 2 === 0 ? 5 : 3;
  const map = maps[(team ? Math.floor(i / 2) : i) % maps.length];
  const seats = Array.from({ length: capacity({ mode: format, size }) },
    (_, id) => id === 0 ? { p } : other === undefined ? null : { p: other });
  const b = mode === 'free'
    ? new Battle(p, level, undefined, null, { mode: format, online: true, map, seed: seed(i) })
    : createGame({ mode: format, level, size, map, online: true, seats, shopRefund: 'timed' }, seed(i));
  controls(b, 0);
  let clock = initialClock(b);
  const seconds = mode === 'dispatch' ? 3000 : mode === 'bomb' ? 2200 : mode === 'tower' ? 1200 : duel ? 120 : 600;
  for (let tick = 0; tick < seconds * hz && !b.rank; tick++) clock = stepGame(b, clock, {});
  if (!b.rank || b.winner == null) {
    draws++;
    return;
  }
  if (b.winner === -1) ties++;
  if (team || duel) {
    const wins = sides.get(size) ?? [0, 0, 0];
    wins[b.winner === -1 ? 2 : b.winner]++;
    sides.set(size, wins);
  }
  for (const f of b.fighters) {
    const row = results[f.p];
    row.games++;
    row.wins += Number(b.winner === f.team);
    row.kills += f.kills;
    row.dmg += f.total;
  }
  duration += b.time;
  games++;
}
if (mode === 'spy') spyTrials();
else {
  if (duel) {
    const n = POWERS.length;
    // 每轮遍历所有能力配对，交换两边席位时保持地图和初始随机种子相同。
    for (let i = 0; i < runs; i++)
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) trial(i * n * n + Math.min(a, b) * n + Math.max(a, b), a, b);
  } else for (let i = 0; i < runs; i++) trial(i);
  console.log(
    mode,
    LEVELS[level].name,
    games + draws,
    '局，超时未计入统计',
    draws,
    '局，平局', ties, '局，平均时长',
    (duration / (games || 1)).toFixed(1),
    '秒',
  );
  for (const [size, wins] of sides) console.log(duel ? '单挑' : `${size}v${size}`, '两侧胜场、平局', wins);
  console.log('角色\t出场\t胜率(%)\t场均伤害\t场均击败');
  for (const r of results.filter((r) => r.games).sort((a, b) => b.wins / b.games - a.wins / a.games)) {
    console.log(
      [
        r.name,
        r.games,
        ((r.wins * 100) / r.games).toFixed(1),
        Math.round(r.dmg / r.games),
        (r.kills / r.games).toFixed(2),
      ].join('\t'),
    );
  }
}

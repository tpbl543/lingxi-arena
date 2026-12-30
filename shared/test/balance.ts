// 固定种子自动对战。用同一套 AI 比较技能，不引入真人操作水平的差异。
import { Dispatch } from '../dispatch/match.ts';
import { Battle } from '../battle.ts';
import { POWERS, CAST, LEVELS } from '../powers.ts';
import { arenas, supportsMap } from '../maps.ts';
import { isMode } from '../modes.ts';
import { undercover } from '../undercover.ts';
const mode = process.argv[2] || 'solo';
const duel = mode === 'duel';
const team = ['bomb', 'tower', 'city', 'dispatch'].includes(mode);
const runs = Number(process.argv[3] ?? (duel ? 9 : 80));
const level = Number(process.argv[4] ?? 1);
if (
  (!duel && !team && !['solo', 'free', 'spy'].includes(mode)) ||
  !Number.isSafeInteger(runs) ||
  runs < 1 ||
  !Number.isInteger(level) ||
  !LEVELS[level]
) {
  console.error('用法  npm run balance -- solo|free|duel|bomb|tower|spy|city|dispatch [局数或轮数] [难度 0–4]');
  process.exit(1);
}
const format = isMode(mode) ? mode : 'solo';
const maps = [...arenas.keys()].filter(id => supportsMap(format, id));
const results = POWERS.map((p) => ({ name: p.name, games: 0, wins: 0, dmg: 0, kills: 0 }));
let duration = 0,
  games = 0,
  draws = 0,
  ties = 0;
function seed(i: number) {
  let s = ((i + 10009) * 11471) >>> 0;
  Math.random = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
// 卧底模式中 team 是席位号。每局按阵营记一次胜负，避免人数多的一方被重复计权。
function spyTrials() {
  const sizes = process.argv[5] ? [Number(process.argv[5])] : undercover.sizes;
  const first = Number(process.argv[6] ?? 0);
  if (sizes.some((n) => !undercover.sizes.includes(n)) || !Number.isSafeInteger(first + runs) || first < 0) {
    console.error('用法  npm run balance -- spy [每种人数局数] [难度 0–3] [人数 5–10] [起始局号]');
    process.exit(1);
  }
  for (const size of sizes) {
    let wins = 0;
    const reasons: Record<string, number> = {};
    for (let i = first; i < first + runs; i++) {
      seed(i + size * 1000);
      const b = new Battle(CAST[i % CAST.length].p, level, () => {}, CAST, {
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
  seed(i);
  const cast = mode === 'free' || duel ? null : CAST;
  const p = role ?? (cast ? cast[i % cast.length].p : i % 18);
  // 乱斗用联机结算规则，确保第一席出局后模拟继续。团队战使用单机的补位规则。
  const b = new (mode === 'dispatch' ? Dispatch : Battle)(p, level, () => {}, cast, {
    online: !team,
    map: maps[i % maps.length],
    mode: format,
    size: duel ? 2 : i % 2 ? 3 : 5,
    seats: duel ? [null, { p: other! }] : [],
  });
  for (const f of b.fighters) f.human = false;
  const seconds = duel ? 90 : mode === 'dispatch' ? 2400 : mode === 'bomb' ? 1800 : mode === 'tower' ? 900 : mode === 'city' ? 481 : 420;
  const hz = duel || mode === 'city' || mode === 'dispatch' ? 60 : 30;
  for (let tick = 0; tick < seconds * hz && !b.rank; tick++) b.step(1 / hz);
  if ((duel || mode === 'city') && b.winner === -1) ties++;
  if (!b.rank) draws++;
  for (const f of b.fighters) {
    const row = results[f.p];
    row.games++;
    row.wins += b.rank ? Number(b.winner === f.team) : 1 / (team ? 2 : b.fighters.length);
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
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) trial(i * (n * n + 1) + Math.min(a, b) * n + Math.max(a, b), a, b);
  } else for (let i = 0; i < runs; i++) trial(i);
  console.log(
    mode,
    LEVELS[level].name,
    games,
    '局，超时',
    draws,
    '局，平局', ties, '局，平均时长',
    (duration / games).toFixed(1),
    '秒',
  );
  console.log('能力\t出场\t胜率(%)\t场均伤害\t场均击败');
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

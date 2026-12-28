// 用独立种子、两侧出生位、三档距离，按对手等权统计。局号区间可拆分运行。
import { Battle, CENTER } from '../battle.ts';
import { CAST, POWERS, CHARLOTTE } from '../powers.ts';
import { UDON } from '../doubles.ts';
import { arenas, supportsMap } from '../maps.ts';
import type { Mode } from '../protocol.ts';

const [mode, count, start = '0', level = '1'] = process.argv.slice(2);
const n = Number(count), first = Number(start);
if (!['duel','solo','tower','bomb','freight','spy','city'].includes(mode) || !Number.isSafeInteger(n) || n <= 0 ||
    !Number.isSafeInteger(first) || first < 0 || !/^[0-4]$/.test(level)) throw Error('模式 局数或轮数 起始局号 难度');
const subject = process.argv[6] === 'charlotte' ? CHARLOTTE : UDON;
const maps = [...arenas.keys()].filter(id => supportsMap(mode as Mode, id));
const rows: Record<string, { wins: number; draws: number; games: number; seconds: number; used: number }> = {};
function trial(i: number, role?: number) {
  let seed = Math.imul(i + 13337, 11471) + (role ?? 0) * 7919;
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const duel = role != null, reverse = duel && i % 2 === 1;
  const b = new Battle(reverse ? role : subject, Number(level), () => {}, duel ? null : CAST, {
    mode: duel ? 'solo' : mode as Mode, online: true, map: maps[i % maps.length],
    size: mode === 'spy' ? 5 + i % 6 : mode === 'freight' || i % 2 ? 5 : 3,
    firstSide: i % 3, seats: duel ? [null, { p: reverse ? subject : role }] : [],
  });
  if (duel) {
    b.fighters.length = 2;
    b.blocks = [];
    b.items = [];
    b.brush = [];
    for (const f of b.fighters) {
      f.x = CENTER.x + (f.id ? 1 : -1) * (65 + (i % 3) * 80);
      f.y = CENTER.y;
    }
  }
  const hero = b.fighters[reverse ? 1 : 0];
  const team = mode === 'spy' ? Number(b.secret!.spies.includes(hero.id)) : hero.team;
  const tag = duel ? POWERS[role].title : mode + '-' + team;
  const row = rows[tag] ??= { wins: 0, draws: 0, games: 0, seconds: 0, used: 0 };
  for (const f of b.fighters) f.human = false;
  const limit = duel ? 210 : mode === 'bomb' ? 1800 : 900;
  let used = false;
  for (let j = 0; j < 60 * limit && !b.rank; j++) {
    b.step(1 / 60);
    if (!used && (subject === CHARLOTTE ? b.beasts : b.doubles).some(v => v.owner === hero.id)) used = true;
  }
  row.wins += Number(!!b.rank && b.winner === team);
  row.draws += Number(!b.rank || b.winner == null || b.winner < 0);
  row.games++;
  row.seconds += Math.round(b.time);
  row.used += Number(used);
}
for (let i = first; i < first + n; i++) {
  if (mode === 'duel') {
    for (let p = 0; p < POWERS.length; p++) if (p !== subject) trial(i, p);
  } else trial(i);
}
console.log(JSON.stringify(rows));

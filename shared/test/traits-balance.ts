// Each seed and seat order is repeated unmodified with and without a free slot.
// Only the focal player's trait changes. Both players run the ordinary duel AI.
import { Battle } from '../battle.ts';
import { plain } from '../festival.ts';
import { POWERS } from '../powers.ts';
import { skinFor } from '../skins.ts';

const rounds = Number(process.argv[2] ?? 1);
if (!Number.isSafeInteger(rounds) || rounds < 1) throw Error('请选择正整数轮次');
const results = new Map<string, { n:number; wins:number; baseline:number; time:number; baseTime:number }>();
for (let round = 0; round < rounds; round++) {
  for (let p = 0; p < POWERS.length; p++) {
    const rival = (p + 1 + round % (POWERS.length - 1)) % POWERS.length;
    const seed = 10000 + round * POWERS.length + p;
    for (const id of [0,1]) {
      let baseline = 0, baseTime = 0;
      for (let slot = -1; slot < 3; slot++) {
        const seats = [0,1].map(i => ({
          p: i === id ? p : rival,
          look: i === id && slot >= 0 ? {...plain(), skin:0, trait:slot} : plain(),
        }));
        const b = new Battle(seats[0].p,1,undefined,null,{
          seed, mode:'duel', online:true, size:2, seats, map:seed % 8,
        });
        for (const f of b.fighters) f.human = false;
        for (let tick=0; tick < 90*60 && !b.rank; tick++) b.step(1/60);
        if (!b.rank) throw Error('单挑未结算');
        const win = b.winner === -1 ? 0.5 : +(b.winner === id);
        if (slot < 0) {
          baseline = win;
          baseTime = b.time;
          continue;
        }
        for (const key of [skinFor(p,slot+1)!.trait,'全体']) {
          const entry = results.get(key) ?? {n:0,wins:0,baseline:0,time:0,baseTime:0};
          entry.n++;
          entry.wins += win;
          entry.baseline += baseline;
          entry.time += b.time;
          entry.baseTime += baseTime;
          results.set(key, entry);
        }
      }
    }
  }
}
for (const [key, row] of results) {
  const avg = (sum:number) => (sum/row.n).toFixed(2);
  console.log(key, row.n, '组对照，胜率变动', avg(100*(row.wins-row.baseline)), '个百分点，平均时长', avg(row.baseTime),'→',avg(row.time),'秒');
}

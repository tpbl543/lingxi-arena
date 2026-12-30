// 圈边专项。保留地图与双方 AI，只设置剩余人数、时间和起点，不计入完整对局胜率。
import { Battle, CENTER, distance, offset, type Entity, type Fighter } from '../battle.ts';
import { arenas, supportsMap } from '../maps.ts';
import { CAST, LEVELS } from '../powers.ts';
import { hz } from '../simulation/kernel.ts';

class StormTrial extends Battle {
  swapped = false;
  override cast(f: Fighter, i: number, aim: Entity, released: number | null = null) {
    const outside = f === this.me && i === 0 && distance(f, CENTER) > this.radius;
    const success = super.cast(f, i, aim, released);
    if (outside && success && distance(f, CENTER) < this.radius && distance(this.fighters[1], CENTER) > this.radius)
      this.swapped = true;
    return success;
  }
}

const level = LEVELS.findIndex(a => a.name === '极限');
for (const mode of ['solo', 'duel'] as const) {
  let played = 0, swapped = 0;
  for (const map of arenas.keys()) {
    if (!supportsMap(mode, map)) continue;
    for (const { p } of CAST) {
      if (p === 14) continue;
      const b = new StormTrial(14, level, undefined, CAST, {
        mode, map, online: true, seed: 80100 + 100 * map + p, seats: [null, { p }],
      });
      b.fighters.length = 2;
      b.time = mode === 'solo' ? 163 : 35;
      b.step(1 / hz);
      const angle = (map + p) * Math.PI / 4;
      const [bot, rival] = b.fighters;
      Object.assign(bot, offset(CENTER, angle, b.radius - 65));
      Object.assign(rival, offset(CENTER, angle, 100));
      for (const f of b.fighters) {
        b.free(f);
        f.human = false;
        f.think = 0;
      }
      if (distance(bot, CENTER) >= b.radius || distance(rival, CENTER) >= b.radius) continue;
      played++;
      for (let i = 0; i < 2 * hz && !b.rank && !b.swapped; i++) b.step(1 / hz);
      if (b.swapped) swapped++;
    }
  }
  console.log(mode, LEVELS[level].name, played, '组，2 秒内把对手换出风暴安全区', swapped, '次');
}

import type { Career, Mastery } from '../../shared/career';
import type { RewardAmounts } from '../../shared/rewards';
import { accountXP, feats, growth, levelOf, milestones, titleOf } from '../../shared/career';
import { rankResult } from './render/rank-result';

export type Settlement = Pick<Career, 'current' | 'experience' | 'last' | 'income' | 'heroes'> & {
  receipt: NonNullable<Career['receipt']>;
  old?: Mastery;
  balance?: RewardAmounts;
};

// Coins and diamonds are match deltas. Both festival crystals and fragments
// are balances and can also change through tasks or gifts while playing.
export function walletAt(data: Settlement, progress: number): Partial<RewardAmounts> {
  const { balance, income } = data;
  if (!income) return balance ?? {};
  const remaining = Math.max(0, 1 - progress) ** 3;
  const count = (total: number, gain: number) => Math.max(0, total - Math.round(gain * remaining));
  return {
    coins: balance && count(balance.coins, income.coins),
    diamonds: balance && count(balance.diamonds, income.diamonds),
    fragments: balance?.fragments,
    crystals: balance?.crystals ?? income.points,
  };
}

export function progressOf({ experience, receipt, current, last, income, old, heroes }: Settlement) {
  const before = growth(Math.max(0, experience - receipt.gain));
  const after = growth(experience);
  const xp = {
    ...after, gain: receipt.gain, leveled: before.level < after.level,
    bars: { '--rank-from': before.progress / accountXP.step, '--rank-to': after.progress / accountXP.step },
  };
  const rank = last?.rated ? rankResult(current.points, last) : undefined;
  const details: string[] = [];
  if (last) {
    const level = levelOf(heroes.find(h => h.power === last.power)?.xp ?? 0);
    const previous = levelOf(old?.xp ?? 0);
    details.push(titleOf(level) + ' Lv.' + level + '　熟练度 +' + last.xp);
    for (const [at,, reward] of milestones) if (at > previous && at <= level) details.push('解锁' + reward);
    if (last.feat && !old?.feat) details.push('解锁成就 · ' + feats[last.power][0]);
    if (!income) details.push(receipt.mode === 'duel'
      ? '单挑战绩已记录，未获对局奖励。短局需双方以真人身份完赛，且本人造成伤害。'
      : '本局未达到有效对局奖励条件');
  }
  const d = income?.details;
  if (d) details.push('基础 '+d.base+'　胜利 +'+d.win+'　奖牌 +'+d.medal+'　送达 +'+d.delivery+'　首局 +'+d.first,
    '签到 +'+d.signPercent+'%　外观 +'+d.skinPercent+'%　上限扣减 '+d.capped+'　今日剩余 '+(100-d.dailyCoins));
  return { xp, rank, details };
}

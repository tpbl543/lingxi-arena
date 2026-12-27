import type { MotionProfile } from '../../rig/types';

// 远程锁定先收稳上身，箭矢沿瞄准方向释放。星辉另一手持长弓。
const base: MotionProfile = {
  gait: 'run', stride: 1.12, swing: 1.04, bounce: 0.91,
  lead: -1, attack: 'thrust', skills: ['guard', 'thrust', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, stride: 1.22, bounce: 0.99 },
  史诗: { ...base, bounce: 0.83, swing: 0.91 },
  传说: { ...base, stride: 0.98, swing: 0.86 },
  星辉: { ...base, swing: 0.63, bounce: 0.71 },
} as const;

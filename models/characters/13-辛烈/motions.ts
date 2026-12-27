import type { MotionProfile } from '../../rig/types';

// 连锁闪电横引，雷闪突进，雷暴高举。大衣和披肩限制长步。
const base: MotionProfile = {
  gait: 'run', stride: 1.1, swing: 1.01, bounce: 0.94,
  lead: 1, attack: 'thrust', skills: ['sweep', 'thrust', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, stride: 1.03, swing: 0.94 },
  史诗: { ...base, stride: 1.01, bounce: 0.9 },
  传说: { ...base, stride: 0.95, swing: 0.96 },
  星辉: { ...base, stride: 0.98, bounce: 0.87, swing: 0.91 },
} as const;

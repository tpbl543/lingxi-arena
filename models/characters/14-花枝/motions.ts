import type { MotionProfile } from '../../rig/types';

// 种子向前，回春内收，荆棘向上。拿水壶与法杖时缩小腕部晃动。
const base: MotionProfile = {
  gait: 'run', stride: 0.93, swing: 0.97, bounce: 1.17,
  lead: -1, attack: 'thrust', skills: ['thrust', 'guard', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.68, bounce: 0.86 },
  史诗: { ...base, stride: 0.87, swing: 0.87 },
  传说: { ...base, stride: 0.83, bounce: 1.03 },
  星辉: { ...base, swing: 0.71, bounce: 0.94, attack: 'raise' },
} as const;

import type { MotionProfile } from '../../rig/types';

// 托着探照灯的手向前冲拳，铁壁收紧，裂地震展开。
const base: MotionProfile = {
  gait: 'run', stride: 1.01, swing: 0.8, bounce: 0.81,
  lead: -1, attack: 'thrust', skills: ['thrust', 'guard', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, stride: 1.07, swing: 0.86 },
  史诗: { ...base, swing: 0.74, bounce: 0.76 },
  传说: { ...base, stride: 0.87, swing: 0.68, bounce: 0.68 },
  星辉: { ...base, stride: 0.92, swing: 0.71, bounce: 0.72 },
} as const;

import type { MotionProfile } from '../../rig/types';

// 伸掌横扫散射，向前布设炮台，风暴环身。披风和厚手甲限制摆臂。
const base: MotionProfile = {
  gait: 'run', stride: 0.97, swing: 0.86, bounce: 0.79,
  lead: 1, attack: 'thrust', skills: ['sweep', 'thrust', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, stride: 1.07, swing: 1.05 },
  史诗: { ...base, swing: 0.95, bounce: 0.84 },
  传说: { ...base, stride: 0.94, swing: 0.8 },
  星辉: { ...base, stride: 0.9, swing: 0.75, bounce: 0.72 },
} as const;

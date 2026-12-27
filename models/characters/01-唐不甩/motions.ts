import type { MotionProfile } from '../../rig/types';

// 吞噬时收臂护身，返还时横扫。零食盒和法杖会限制摆臂。
const base: MotionProfile = {
  gait: 'run', stride: 1.01, swing: 0.94, bounce: 0.93,
  lead: -1, attack: 'thrust', skills: ['guard', 'sweep', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.67, bounce: 0.78 },
  史诗: { ...base, swing: 1.01, stride: 1.09 },
  传说: { ...base, stride: 0.9, attack: 'raise' },
  星辉: { ...base, swing: 0.72, bounce: 0.84, attack: 'raise' },
} as const;

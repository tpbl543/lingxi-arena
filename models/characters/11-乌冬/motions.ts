import type { MotionProfile } from '../../rig/types';

// 用空出的手分身、换位和展开阵势。另一手提桶或托茶盘，茶盘最平稳。
const base: MotionProfile = {
  gait: 'run', stride: 1.01, swing: 0.81, bounce: 1.12,
  lead: 1, attack: 'thrust', skills: ['thrust', 'sweep', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.6, bounce: 0.64, stride: 0.86 },
  史诗: { ...base, swing: 0.83, bounce: 0.92 },
  传说: { ...base, stride: 1.11, swing: 1.07, bounce: 1.19 },
  星辉: { ...base, swing: 0.9, bounce: 1.05 },
} as const;

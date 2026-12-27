import type { MotionProfile } from '../../rig/types';

// 鹰眼向前瞄准，洞察抬手，锁定后横向追踪。用放大镜时压低起伏。
const base: MotionProfile = {
  gait: 'run', stride: 0.96, swing: 1.02, bounce: 1.22,
  lead: 1, attack: 'thrust', skills: ['thrust', 'raise', 'sweep'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 1.06, stride: 1.04 },
  史诗: { ...base, bounce: 1.07, swing: 0.94 },
  传说: { ...base, swing: 0.74, bounce: 0.83, attack: 'raise' },
  星辉: { ...base, swing: 0.71, bounce: 0.78, attack: 'raise' },
} as const;

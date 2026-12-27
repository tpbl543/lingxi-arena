import type { MotionProfile } from '../../rig/types';

// 起跑压低重心，瞬袭前冲，残影连斩横扫。长外套略收步幅。
const base: MotionProfile = {
  gait: 'run', stride: 1.34, swing: 1.18, bounce: 0.86,
  lead: -1, attack: 'sweep', skills: ['thrust', 'burst', 'sweep'],
};

export default {
  原皮: base,
  勇者: { ...base, stride: 1.28, swing: 1.24 },
  史诗: { ...base, swing: 1.1, bounce: 0.82 },
  传说: { ...base, stride: 1.14, swing: 1.05 },
  星辉: { ...base, stride: 1.21, swing: 1.08, bounce: 0.78 },
} as const;

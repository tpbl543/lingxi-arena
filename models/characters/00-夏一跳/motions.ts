import type { MotionProfile } from '../../rig/types';

// 信件在前手。双手抱箱时缩小摆臂，披风落在腿后时减小跨步。
const base: MotionProfile = {
  gait: 'run', stride: 1.1, swing: 0.98, bounce: 1.08,
  lead: -1, attack: 'thrust', skills: ['thrust', 'burst', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.88 },
  史诗: { ...base, swing: 0.6, bounce: 0.76, attack: 'guard' },
  传说: { ...base, stride: 0.95, bounce: 0.9 },
  星辉: { ...base, stride: 1.02, swing: 1.05 },
} as const;

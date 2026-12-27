import type { MotionProfile } from '../../rig/types';

// 火种盒需保持平稳。汲取前探，再生回抱，复苏举手。
const base: MotionProfile = {
  gait: 'run', stride: 1.01, swing: 0.72, bounce: 0.81,
  lead: -1, attack: 'thrust', skills: ['thrust', 'guard', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.93, bounce: 0.94 },
  史诗: { ...base, swing: 0.68, bounce: 0.77 },
  传说: { ...base, stride: 0.92, swing: 0.97, attack: 'sweep' },
  星辉: { ...base, stride: 0.93, swing: 0.66, bounce: 0.72 },
} as const;

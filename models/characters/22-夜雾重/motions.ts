import type { MotionProfile } from '../../rig/types';

// 影钉定向投掷，影遁转身扫击，影牢展开。端茶时收腕，长袍时收步。
const base: MotionProfile = {
  gait: 'run', stride: 0.91, swing: 0.86, bounce: 0.84,
  lead: -1, attack: 'thrust', skills: ['thrust', 'sweep', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.71, bounce: 0.79 },
  史诗: { ...base, stride: 0.96, swing: 0.91 },
  传说: { ...base, stride: 0.87, swing: 0.78 },
  星辉: { ...base, stride: 0.85, swing: 0.81, bounce: 0.72 },
} as const;

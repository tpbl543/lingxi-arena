import type { MotionProfile } from '../../rig/types';

// 暗袭前突，潜行收身，烟幕展开。贴地疾跑时保持车票朝前。
const base: MotionProfile = {
  gait: 'run', stride: 1.13, swing: 0.93, bounce: 0.78,
  lead: -1, attack: 'sweep', skills: ['thrust', 'guard', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, stride: 1.06, swing: 0.89 },
  史诗: { ...base, swing: 0.81, bounce: 0.73 },
  传说: { ...base, stride: 1.04, swing: 1.03, attack: 'thrust' },
  星辉: { ...base, stride: 0.98, swing: 0.84, bounce: 0.69 },
} as const;

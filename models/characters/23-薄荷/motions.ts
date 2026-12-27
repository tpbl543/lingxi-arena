import type { MotionProfile } from '../../rig/types';

// 回溯沿表盘方向横挥，凝滞向前点按，重启举表。披肩回摆略收。
const base: MotionProfile = {
  gait: 'run', stride: 1.04, swing: 0.91, bounce: 1.12,
  lead: -1, attack: 'thrust', skills: ['sweep', 'thrust', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, stride: 1.09, swing: 0.86 },
  史诗: { ...base, bounce: 0.98, swing: 0.79 },
  传说: { ...base, stride: 0.93, swing: 0.76 },
  星辉: { ...base, stride: 0.89, swing: 0.73, attack: 'raise' },
} as const;

import type { MotionProfile } from '../../rig/types';

// 全套保持轮椅坐姿，腿和轮椅不做迈步。笔、光屏和书页缩小抬手幅度。
const base: MotionProfile = {
  gait: 'seated', stride: 0.6, swing: 0.85, bounce: 0.62,
  lead: -1, attack: 'thrust', skills: ['sweep', 'guard', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.8 },
  史诗: { ...base, swing: 0.68, attack: 'sweep' },
  传说: { ...base, swing: 0.74, attack: 'raise' },
  星辉: { ...base, swing: 0.65, bounce: 0.6 },
} as const;

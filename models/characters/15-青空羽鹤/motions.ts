import type { MotionProfile } from '../../rig/types';

// 折扇平扫送出风刃，顺风展开，龙卷风抬手。宽袖收小摆幅。
const base: MotionProfile = {
  gait: 'run', stride: 1, swing: 0.91, bounce: 0.96,
  lead: -1, attack: 'sweep', skills: ['sweep', 'burst', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 1.07, stride: 1.05 },
  史诗: { ...base, stride: 0.91, swing: 0.85 },
  传说: { ...base, swing: 0.8, bounce: 0.88 },
  星辉: { ...base, stride: 0.92, swing: 0.88, bounce: 0.86 },
} as const;

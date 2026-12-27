import type { MotionProfile } from '../../rig/types';

// 移形侧挥，移物前指，错位抬起钥匙。空手时扩大身前动作。
const base: MotionProfile = {
  gait: 'run', stride: 0.99, swing: 0.88, bounce: 1.06,
  lead: -1, attack: 'thrust', skills: ['sweep', 'thrust', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.82, bounce: 1 },
  史诗: { ...base, stride: 1.08, attack: 'sweep' },
  传说: { ...base, stride: 0.96, swing: 1.05, attack: 'sweep' },
  星辉: { ...base, swing: 0.72, bounce: 0.92, attack: 'raise' },
} as const;

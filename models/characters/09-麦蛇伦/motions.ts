import type { MotionProfile } from '../../rig/types';

// 重心偏低。撼地向外爆发，蓄势内收防御，狂化举臂。
const base: MotionProfile = {
  gait: 'run', stride: 0.92, swing: 0.81, bounce: 0.74,
  lead: -1, attack: 'thrust', skills: ['burst', 'guard', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, stride: 1.01, swing: 1.03 },
  史诗: { ...base, stride: 0.86, swing: 0.78 },
  传说: { ...base, swing: 0.93, bounce: 0.82 },
  星辉: { ...base, stride: 0.84, swing: 0.72, bounce: 0.68 },
} as const;

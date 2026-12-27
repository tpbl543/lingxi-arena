import type { MotionProfile } from '../../rig/types';

// 复刻先指向目标，镜像横引，万象高举。星辉掌心托着晶体。
const base: MotionProfile = {
  gait: 'run', stride: 1.12, swing: 1.03, bounce: 0.97,
  lead: -1, attack: 'thrust', skills: ['thrust', 'sweep', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 1.1 },
  史诗: { ...base, bounce: 1.08, stride: 1.06 },
  传说: { ...base, stride: 0.92, swing: 0.89 },
  星辉: { ...base, swing: 0.79, attack: 'raise' },
} as const;

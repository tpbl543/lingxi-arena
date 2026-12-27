import type { MotionProfile } from '../../rig/types';

// 牵丝点射，飞索抬腕，天罗横向铺开。持牌前手保留手腕朝向。
const base: MotionProfile = {
  gait: 'run', stride: 1.09, swing: 1.04, bounce: 0.93,
  lead: -1, attack: 'sweep', skills: ['thrust', 'raise', 'sweep'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.94, bounce: 0.89 },
  史诗: { ...base, swing: 0.81, attack: 'thrust' },
  传说: { ...base, stride: 1, swing: 0.91 },
  星辉: { ...base, swing: 0.78, stride: 0.98, attack: 'thrust' },
} as const;

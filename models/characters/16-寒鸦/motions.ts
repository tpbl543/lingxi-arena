import type { MotionProfile } from '../../rig/types';

// 持羽前指，冰墙上提，领域向外展开。厚外套减少纵向跳动。
const base: MotionProfile = {
  gait: 'run', stride: 1.06, swing: 0.87, bounce: 0.92,
  lead: -1, attack: 'thrust', skills: ['thrust', 'raise', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, stride: 1.12, swing: 1.06 },
  史诗: { ...base, stride: 0.89, swing: 0.74, bounce: 0.75 },
  传说: { ...base, stride: 0.96, swing: 0.94, attack: 'sweep' },
  星辉: { ...base, stride: 0.91, swing: 0.76, bounce: 0.81 },
} as const;

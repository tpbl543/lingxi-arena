import type { MotionProfile } from '../../rig/types';

// 猎眼抬手，召狼前指，兽群展开。抱猫、持伞时保护胸前道具。
const base: MotionProfile = {
  gait: 'run', stride: 0.91, swing: 0.92, bounce: 1.02,
  lead: -1, attack: 'thrust', skills: ['raise', 'thrust', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.6, bounce: 0.73, attack: 'guard' },
  史诗: { ...base, stride: 0.82, swing: 0.62, bounce: 0.77 },
  传说: { ...base, stride: 0.89, swing: 0.79 },
  星辉: { ...base, swing: 0.72, bounce: 0.85, attack: 'raise' },
} as const;

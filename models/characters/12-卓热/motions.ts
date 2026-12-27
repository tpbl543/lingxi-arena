import type { MotionProfile } from '../../rig/types';

// 前手持饭盒或火种，爆炎直发，烈火步爆发，天火高举。
const base: MotionProfile = {
  gait: 'run', stride: 1.08, swing: 0.69, bounce: 0.85,
  lead: 1, attack: 'thrust', skills: ['thrust', 'burst', 'raise'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.65, bounce: 0.79 },
  史诗: { ...base, swing: 1.01, bounce: 0.95 },
  传说: { ...base, stride: 0.94, swing: 0.89, attack: 'sweep' },
  星辉: { ...base, swing: 0.95, attack: 'raise' },
} as const;

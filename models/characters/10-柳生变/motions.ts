import type { MotionProfile } from '../../rig/types';

// 八极拳出拳、回身扫腿、贴肩发力。长袴缩短跨步，维持下盘稳定。
const base: MotionProfile = {
  gait: 'run', stride: 1.18, swing: 1.16, bounce: 0.85,
  lead: -1, attack: 'thrust', skills: ['thrust', 'sweep', 'burst'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 1.22, bounce: 0.91 },
  史诗: { ...base, stride: 0.92, swing: 1.09 },
  传说: { ...base, stride: 0.97, swing: 1.13 },
  星辉: { ...base, stride: 0.94, bounce: 0.79 },
} as const;

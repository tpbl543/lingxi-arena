import type { MotionProfile } from '../../rig/types';

// 钢臂前冲盾击，反射向外弹开，坚守交臂。持杯或钢管的另一臂少摆。
const base: MotionProfile = {
  gait: 'run', stride: 0.88, swing: 0.71, bounce: 0.72,
  lead: -1, attack: 'thrust', skills: ['thrust', 'burst', 'guard'],
};

export default {
  原皮: base,
  勇者: { ...base, swing: 0.65, bounce: 0.68 },
  史诗: { ...base, swing: 0.67, stride: 0.85 },
  传说: { ...base, swing: 0.93, stride: 0.99 },
  星辉: { ...base, swing: 0.79, bounce: 0.67, stride: 0.82 },
} as const;

import { grades } from '../shared/skins';
import type { MotionProfile } from './rig/types';
import 夏一跳 from './characters/00-夏一跳/motions';
import 唐不甩 from './characters/01-唐不甩/motions';
import 骆泽 from './characters/02-骆泽/motions';
import 夏娃 from './characters/03-夏娃/motions';
import 夏天 from './characters/04-夏天/motions';
import 夏萝可 from './characters/05-夏萝可/motions';
import 马赫 from './characters/06-马赫/motions';
import 柯格勃 from './characters/07-柯格勃/motions';
import 梅丽莎 from './characters/08-梅丽莎/motions';
import 麦蛇伦 from './characters/09-麦蛇伦/motions';
import 柳生变 from './characters/10-柳生变/motions';
import 乌冬 from './characters/11-乌冬/motions';
import 卓热 from './characters/12-卓热/motions';
import 辛烈 from './characters/13-辛烈/motions';
import 花枝 from './characters/14-花枝/motions';
import 青空羽鹤 from './characters/15-青空羽鹤/motions';
import 寒鸦 from './characters/16-寒鸦/motions';
import 铁块 from './characters/17-铁块/motions';
import 能咪 from './characters/18-能咪/motions';
import 游侠 from './characters/19-游侠/motions';
import 白尼 from './characters/20-白尼/motions';
import 灵响 from './characters/21-灵响/motions';
import 夜雾重 from './characters/22-夜雾重/motions';
import 薄荷 from './characters/23-薄荷/motions';
import 零 from './characters/24-零/motions';

// 下标与 skinIndex 对齐。档位按名称绑定，避免把角色的能力编号当成素材编号。
const profiles: readonly Record<(typeof grades)[number], MotionProfile>[] = [
  夏一跳, 唐不甩, 骆泽, 夏娃, 夏天,
  夏萝可, 马赫, 柯格勃, 梅丽莎, 麦蛇伦,
  柳生变, 乌冬, 卓热, 辛烈, 花枝,
  青空羽鹤, 寒鸦, 铁块, 能咪, 游侠,
  白尼, 灵响, 夜雾重, 薄荷, 零,
];

export function motionProfile(id: number, tier: number): MotionProfile {
  if (!Number.isInteger(id) || !Number.isInteger(tier) || !profiles[id] || !grades[tier])
    throw new RangeError(`无对应的角色动作（${id}, ${tier}）`);
  return profiles[id][grades[tier]];
}

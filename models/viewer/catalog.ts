export type Skin = {
  id: number;
  tier: number;
  alias: string;
  grade: string;
  skin: string;
  key: string;
};

export const moves = {
  idle: '待机',
  run: '移动',
  attack: '普攻',
  skill1: '技能一',
  skill2: '技能二',
  skill3: '技能三',
  evade: '闪避',
};

export function clipName(name: string) {
  const token = name.toLowerCase().match(/(?:^|[^a-z0-9])(idle|run|attack|skill[1-3]|evade)(?:$|[^a-z0-9])/);
  return token?.[1] ?? name;
}

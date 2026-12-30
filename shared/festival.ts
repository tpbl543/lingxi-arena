export const opening = Date.parse('2026-12-25T00:00:00+08:00');
export const second = Date.parse('2026-12-31T00:00:00+08:00');
export const midnight = Date.parse('2027-01-01T00:00:00+08:00');
export const closing = Date.parse('2027-01-04T00:00:00+08:00');
export const phase = (time: number) => time < opening || time >= closing ? 0 : time < second ? 1 : 2;
export const frames = ['默认头像框','初雪来信','圣诞奇迹','午夜钟声','极光之夜','璀璨新纪元','零点永恒','焰心之冕','深海星环','黑曜圣翼','连续签到'];
export const inks = ['默认昵称','冰川蓝','圣诞红','松林绿','星耀金','极光幻彩','跨年烟火','永恒零点','樱花落','苍穹流光','熔金之锋'];
export const titles = ['隐藏称号','雪夜旅人','圣诞送礼人','零点猎手','冬夜奇迹','冰雪舞者','圣夜主宰','宿命之约','万象迎新','跨越星河','2027 · 新纪元见证者','逐星旅客','破晓领航员','风雨投递','一年的回信'];
export const signAwards = [[30,'frame',10],[180,'title',13],[365,'title',14]] as const;
export const collection = {frame:frames, ink:inks, title:titles};
export type Slot = keyof typeof collection;
export type Look = Record<Slot, number> & { skin?: number; trait?: number };
export const plain = ():Look => ({frame:0,ink:0,title:0});
export const pass = [
  [20,'frame',1],[40,'ink',1],[60,'ink',2],[60,'ink',3],[100,'frame',2],[140,'effect',1],
  [180,'frame',3],[220,'ink',4],[260,'frame',4],[300,'ink',5],[340,'frame',5],[380,'ink',6],
  [420,'effect',2],[460,'ink',7],[500,'frame',6],
] as const;
export const effects = ['','圣诞礼物 · 击败','群星降临 · 登场'];
export const shop = [
  ['ink',8,80,0],['title',11,120,0],['frame',7,200,0],['ink',9,300,0],
  ['frame',8,0,18],['title',12,0,24],['ink',10,0,32],['frame',9,480,40],
] as const;
export type Stats = { games:number; wins:number; kills:number; gifts:number; dodges:number; reversals:number;
  mvp:number; days:number; roles:number; duels:number; repeat:number; newYear:number; snow:number; grantedCrystals?:number };
export const emptyStats = ():Stats => ({games:0,wins:0,kills:0,gifts:0,dodges:0,reversals:0,mvp:0,days:0,roles:0,duels:0,repeat:0,newYear:0,snow:0});
export function missions(s:Stats) {
  return [
    ['完成有效对局',s.games,0,15],['获得胜利',s.wins,0,5],['每日首局',s.days,0,20],
    ['初访雪夜钟城',s.snow,1,40],['使用不同角色',s.roles,5,50],['真人单挑',s.duels,3,40],
    ['圣诞 · 送回礼物',s.gifts,5,60],['迎新 · 12.31 起完成钟城对局',s.newYear,1,60,second],
  ] as const;
}
export const crystals = (s:Stats) => missions(s).reduce((n,[,v,t,p])=>n+p*(t ? +(v>=t) : v),s.grantedCrystals ?? 0);
export function challenges(s:Stats) {
  const both = s.gifts>=5 && s.newYear>0;
  return [
    ['参与活动',s.games,1],['送回礼物',s.gifts,30],['完成击败',s.kills,30],['绝境逆转',s.reversals,1],
    ['完美闪避',s.dodges,5],['获得 MVP',s.mvp,3],['与同一玩家单挑',s.repeat,3],['使用不同角色',s.roles,5],
    ['双节任务',+(s.gifts>=5)+ +(s.newYear>0),2,second],['双节任务并集齐 500 结晶',+both+ +(crystals(s)>=500),2,second],
  ] as const;
}
// A target of zero is repeatable. Only currently available finite goals need a reminder.
export function festivalPending(stats:Stats, now:number) {
  return !!phase(now) && (
    missions(stats).some(([, value, target, , starts = opening]) => now >= starts && value < target) ||
    challenges(stats).some(([, value, target, starts = opening]) => now >= starts && value < target)
  );
}
export type Wallet = { coins:number; diamonds:number; owned:number[] };
export type FestivalPage = Wallet & { now:number; look:Look; stats:Stats; points:number; milestones?:number[];
  year:{games:number;kills:number;mvp:number;power?:number;peak:number;rival?:string;wins:number;losses:number} };
export function unlocked(page:FestivalPage,slot:Slot,id:number) {
  if (!id) return true;
  const award=signAwards.find(([,key,item])=>key===slot && item===id);
  if (award) return page.milestones?.includes(award[0]) ?? false;
  if (page.owned.some(i=>shop[i]?.[0]===slot && shop[i][1]===id)) return true;
  if (slot==='title') {
    const task=challenges(page.stats)[id-1];
    return !!task && task[1]>=task[2];
  }
  return pass.some(([target,key,item])=>key===slot && item===id && page.points>=target);
}

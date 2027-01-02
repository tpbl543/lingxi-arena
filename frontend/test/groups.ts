import { isMode, modeNames } from '../../shared/modes';
import type { Mode } from '../../shared/protocol';

export const pages = {
  default: '默认服务、切服与恢复',
  startup: '主页面启动',
  activity: '在线人数和模式热度',
  theme: '线稿、观察和黑屏',
  training: '离线教程',
  slider: '人数和阵营点选',
  orientation: '手机横屏与全屏指引',
  touch: '手机摇杆和触控',
  terrain: '地图缓存与画布恢复',
  ending: '练习快进、终局慢镜头和再来一局',
  'city-lobby': '迁城之战模式说明、选人和单人对局',
  offline: '离线通知、选角、帮助和暂停',
  links: '登录与邀请链接',
  rooms: '房间目录、断线和恢复',
  account: '账号、战绩、匹配、切服和教程同步',
  polls: '通知投票、二次确认和已读后提醒',
  alerts: '分级通知、定时插播与阅读确认',
  admin: '后台、建议、通知、角色编辑和账户管理',
  turnstile: "人机验证、自动恢复和反馈重试",
};
export type PageGroup = keyof typeof pages;
const pageNames = Object.keys(pages) as PageGroup[];
const modes = Object.keys(modeNames) as Mode[];
const localOnly = new Set<PageGroup>(['default', 'training', 'slider', 'orientation', 'touch', 'terrain', 'ending', 'city-lobby', 'offline']);

export function selectGroups(args: string[], rtc = false) {
  const skipRematch = rtc && args.includes('--no-rematch');
  if (skipRematch) args = args.filter(name => name !== '--no-rematch');
  const ui = new Set<PageGroup>();
  const games = new Set<Mode>();
  for (const name of args) {
    if (isMode(name)) games.add(name);
    else if (!rtc && Object.hasOwn(pages, name)) ui.add(name as PageGroup);
    else if (name !== '--games' && (rtc || name !== '--ui'))
      throw Error('未知测试组 ' + name + '，用 --list 查看可选项');
  }
  if (!rtc && (!args.length || args.includes('--ui'))) pageNames.forEach(name => ui.add(name));
  if (!args.length || (args.includes('--games') && !games.size)) modes.forEach(mode => games.add(mode));
  const staticOnly = !games.size && [...ui].every(name => localOnly.has(name));
  return { ui, games, staticOnly, skipRematch };
}

export function smokePlan(rtc = false) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--list') {
    if (!rtc) console.table(pages);
    console.table(modeNames);
    if (rtc) console.log('--no-rematch  跳过单挑打完再战的长流程');
    console.log('可同时指定多个组。省略组名运行全部。');
    process.exit(0);
  }
  const plan = selectGroups(args, rtc);
  console.log(rtc ? '好友直连' : plan.staticOnly ? '离线页面' : '本地联调', [...plan.ui, ...plan.games].join(' '));
  if (plan.skipRematch) console.log('跳过单挑再战');
  return plan;
}

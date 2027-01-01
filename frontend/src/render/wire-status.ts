import type { Battle, Fighter } from '../../../shared/battle';
import { carryingCity } from '../../../shared/city/objectives';
import { floor } from '../../../shared/dispatch/map';
import { carried, Dispatch } from '../../../shared/dispatch/match';
import { cargo, factions, routeNames } from '../../../shared/freight';
import { meter } from './basic';
import { basic, INK, monoCaption, rect, WHITE } from './brush';

type Brush = CanvasRenderingContext2D;
type Status = { title: string; detail: string; carrying?: boolean };

export function combatState(f: Fighter) {
  return f.root ? '禁锢' : f.stun ? '麻痹' : f.over ? '过载' : f.awake ? '觉醒'
    : f.slow ? '减速' : f.absorb ? '吸收' : f.invis ? '隐身' : f.scan ? '洞察'
    : f.counter ? '反射' : f.block ? '格挡' : '';
}

// The objective is personal. Never infer an enemy carrier from an unmasked
// simulation, or show a spectator the followed player's private inventory.
export function playerStatus(b: Battle, spectator: boolean): Status {
  const m = b.me;
  if (spectator) return { title: '观战', detail: '仅旁观' };
  if (b.pauseRound) return { title: '回合结束', detail: b.roundWinner === m.team ? '胜利' : '失利' };
  if (b.caseFile?.down[m.id]) return { title: '倒地', detail: '等待救援' };
  if (m.dead) return { title: '已阵亡', detail: m.respawn > 0 ? Math.ceil(m.respawn) + ' 秒后复活' : '观战中' };
  if (b.mode === 'bomb') {
    const q = b.bomb, attack = m.team === b.attacking;
    if (q.site >= 0) return { title: q.label + ' 点已安放', detail: attack ? '守住装置' : '前往拆除' };
    if (!attack) return { title: '防守方', detail: '守住 A / B' };
    if (q.owner === m.id) return { title: '已带包', detail: '进攻 A / B', carrying: true };
    return { title: '未带包', detail: q.owner === null ? '炸药包掉落' : q.owner >= 0 ? '掩护队友' : '进攻方' };
  }
  if (b instanceof Dispatch) {
    const q = carried(b, m);
    const layer = floor(m) ? '地下' : '地上';
    if (q) return { title: q.real ? '携带真件' : '携带假件', detail: layer + ' · ' + (floor(m) ? '找门' : '投递'), carrying: true };
    return { title: '未带件', detail: layer + (b.bomb.site >= 0 ? ' · ' + b.bomb.label + ' 站引爆' : '') };
  }
  if (b.freight) {
    const q = cargo(b, m);
    return q ? { title: '已带件', detail: q.stolen ? '前往黑市' : routeNames[q.lane] + '签收站', carrying: true }
      : { title: '未带件', detail: factions[m.team] };
  }
  if (b.caseFile) {
    const mine = b.caseFile.pack?.owner === m.id;
    return { title: mine ? '已带件' : '未带件', detail: mine ? '前往签收站' : 'P' + (m.id + 1), carrying: mine };
  }
  if (b.city) {
    const tower = carryingCity(b, m);
    if (!tower) return { title: '未搬塔', detail: '目标分 ' + m.objectives };
    // Control changes on capture. The tower ID retains its original side.
    return {
      title: tower.id >> 1 ? '携带红塔' : '携带蓝塔',
      detail: tower.stolen ? '运回本岸' : '运往对岸',
      carrying: true,
    };
  }
  if (b.gifts) {
    const count = b.gifts.counts[m.id];
    return { title: '携带 ' + count + ' 枚', detail: count ? '送回己方基地' : '寻找金币', carrying: count > 0 };
  }
  return { title: 'Lv.' + (b.teamGame ? m.level : m.level + 1), detail: '击败 ' + m.kills };
}

// Reuse the header above the two meters, including on narrow screens. A
// filled badge means that dropping, delivering or planting is possible.
export function wireHeader(c: Brush, b: Battle, spectator: boolean, key: (action: string) => string, touch: boolean) {
  if (!basic(c)) return;
  const { title, detail, carrying } = playerStatus(b, spectator);
  const m = b.me;
  const active = !spectator && !m.dead && !b.pauseRound && !b.caseFile?.down[m.id];
  const action = active ? b.bombAction(m) : null;
  let text = detail;
  if (action) {
    if (m.action) text = action.name + '中 ' + Math.max(0, action.duration - m.action).toFixed(1) + 's';
    else if (b instanceof Dispatch && b.post.seconds > 0 && action.name !== '投递')
      text = touch ? '长按拆除或拒收' : key('f') + ' 拆除 / ' + key('h') + ' 拒收';
    else text = (touch ? '长按' : '按住 ' + key('f') + ' ') + action.name;
  }
  rect(c, 30, 24, 84, 22, WHITE);
  if (!carrying) rect(c, 31, 25, 82, 20, INK);
  monoCaption(c, title, 72, 35, 15, 78, carrying);
  monoCaption(c, text, 176, 35, 14, 112);

  // 吞噬天地常显余量，复制技能的角色也能储弹。留出目标和交互提示整行。
  const showStock = active && (m.p === 6 || m.stock > 0);
  meter(c, 30, 75, showStock ? 132 : 202, 14, m.energy / 100);
  if (showStock) {
    if (m.stock) rect(c, 172, 73, 60, 20, WHITE);
    monoCaption(c, '储弹 ×' + m.stock, 202, 83, 15, 56, m.stock > 0);
  }
}

// 四字技能名在小号圆形按键里按两字换行，避免挤出单字。
export function wirePadText(slot: number, name: string, value: string, windingUp: boolean) {
  const title = name.length === 4 ? name.slice(0, 2) + '\n' + name.slice(2) : name;
  if (slot === 2) return '大招\n' + (windingUp ? '蓄力中' : value || title);
  return value ? title + '\n' + value : title;
}

// Back each caption with a solid plate so it remains legible over floor lines.
export function wireTag(c: Brush, text: string, x: number, y: number, filled = false) {
  const width = 10 + text.length * 14;
  rect(c, x - width / 2, y - 10, width, 20, filled ? WHITE : INK);
  monoCaption(c, text, x, y, 14, width - 6, filled);
}

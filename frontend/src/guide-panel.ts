import { CENTER, distance, type Battle } from '../../shared/battle';
import { cargo, job, threatened } from '../../shared/freight';
import { undercover } from '../../shared/undercover';
import { hasShop, modeNames } from '../../shared/modes';
import type { View } from './draw';
import type { Scenario } from './scenarios';

function advice(b: Battle, clock: number, use: string) {
  const f = b.me;
  if (b.caseFile?.poll) return '核对目击地点和路线，没有把握时可以弃票。';
  if (f.dead)
    return b.teamGame && b.mode !== 'bomb'
      ? '复活前看小地图，规划下一次支援路线。'
      : '观察存活玩家的站位与走位。';
  if (b.pauseRound) return '下回合攻守互换，注意自己的阵营。';
  if (clock && hasShop(b.mode)) return '打开商店购买装备，观察小地图上的目标位置。';
  switch (b.mode) {
    case 'dispatch': return '按 M 看地图，同号门互通，带真件到敌站长按互动投递。';
    case 'city': return '靠近己方塔，按 ' + use + ' 搬塔过桥。';
    case 'gift': return '靠近拾取，送回己方基地得分。';
    case 'solo':
    case 'duel':
      if (distance(f, CENTER) > b.radius - 100) return '安全区正在逼近，先向中心移动，避免圈外伤害。';
      if (f.energy < 32) return '体力不足，暂停冲刺，借掩体等待回复。';
      if (b.mode === 'duel')
        return f.dash
          ? '闪避冷却中，拉开距离，再找机会反击。'
          : '只有一次生命。横向闪避对手的攻击，接普攻反击。';
      return b.fighters.filter((v) => !v.dead).length <= 3
        ? '进入决赛圈，留好闪避，等对手交出技能再出手。'
        : '击碎木箱找补给，绿十字回血，蓝闪电恢复体力。';
    case 'tower': {
      if (f.hp < f.max * 0.35) return '撤到己方塔后找血包，也可以回核心附近回血。';
      const core = b.core(1 - f.team);
      if (!b.locked(core)) return '已有一路打通，跟随己方小兵进攻敌方核心。';
      const t = b.front(1 - f.team, b.laneFor(f));
      return t && b.minions.some((m) => m.team === f.team && distance(m, t) < 380)
        ? '小兵已进塔，靠近敌塔输出，注意敌方支援。'
        : '跟随小兵推进一路。先拆外塔和内塔，再打核心。';
    }
    case 'bomb': {
      const task = b.bombAction(f);
      if (task) return '停止移动，' + use + '完成' + task.name + '，受击后留意读条。';
      const attack = f.team === b.attacking;
      if (b.bomb.site >= 0)
        return attack ? '守住装置，阻止守方拆除。' : '赶到装置旁拆除。即使攻方全灭也要拆弹。';
      if (!attack) return '防守 A、B 两点，留意装置安放提示。';
      return b.bomb.owner === f.id
        ? '你携带装置。前往 A 或 B 点，站定后' + use + '安放。'
        : b.bomb.owner == null
          ? '靠近掉落的炸药包拾取。'
          : '护送持包队友到目标点，先清理守方。';
    }
    case 'spy': {
      const q = b.caseFile!.pack;
      if (undercover.brief(b, f.id)?.agent)
        return q.checked
          ? '包裹已封签，留意下次取件，注意隐藏身份。'
          : '你是卧底。靠近未封签的包裹，找机会调包。';
      if (q.owner === f.id)
        return q.checked
          ? '送至青色签收站，' + use + '交付真件。'
          : '松开互动键，去紫色中央站验货，防止送出假件。';
      return q.owner == null
        ? '你是快递员。到金色信封旁' + use + '取件。'
        : '观察持件人路线，护送队友验货和签收。';
    }
    case 'freight': {
      if (b.freight!.truck) return '超市正在撤离！在倒计时结束前摧毁运输车。';
      if (threatened(b, f)) return '盗贼正在偷货！加速拉开距离，或交给附近的队友。';
      const action = job(b, f);
      if (action) return use + '完成' + action.kind + '。';
      const q = cargo(b, f);
      return q
        ? '沿' + (q.lane ? '南' : '北') + '线送到对应蓝色签收站，留意身后的盗贼。'
        : '到金色站点取货，优先追回被盗货物。';
    }
  }
}

export class GuidePanel {
  private root = document.createElement('aside');
  private marker = document.createElement('div');
  private game = document.getElementById('game')!;
  private title: HTMLElement;
  private text: HTMLElement;
  private count: HTMLElement;
  constructor(
    private key: (k: string) => string,
    guided: boolean,
  ) {
    this.root.id = 'tutorialCoach';
    this.root.className = 'fieldGuide';
    this.root.innerHTML =
      '<header><b></b><strong></strong><button data-action="' +
      (guided ? 'courseTree' : 'hideTips') +
      '" aria-label="' +
      (guided ? '返回章节' : '关闭提示') +
      '">×</button></header><p role="status"></p>' +
      (guided
        ? '<footer><button data-action="courseSkip">跳过本章</button><button data-action="courseRetry">重练本步</button></footer>'
        : '');
    this.title = this.root.querySelector('strong')!;
    this.text = this.root.querySelector('p')!;
    this.count = this.root.querySelector('b')!;
    this.marker.id = 'trainingHalo';
    this.marker.className = 'objective';
    this.marker.hidden = true;
    this.game.append(this.root, this.marker);
  }
  close() {
    this.root.remove();
    this.marker.remove();
  }
  failed(b: Battle) {
    this.marker.hidden = true;
    this.title.textContent = '再试一次';
    this.text.textContent =
      (b.reason || (b.mode === 'freight' ? '货物已脱手' : '这次没能完成目标')) +
      '。已保留前面的进度，点「重练本步」继续。';
    this.root.classList.add('failed');
  }
  draw(b: Battle, v: View, scenario: Scenario | null, clock: number) {
    const goal = scenario?.goal(this.key, v.touch);
    const title = goal?.title ?? modeNames[b.mode];
    const task = goal?.task ?? advice(b, clock, v.touch ? '长按互动' : '长按 ' + this.key('f'));
    const count = scenario ? scenario.stage + 1 + ' / 3' : '实战提示';
    if (this.count.textContent !== count) this.count.textContent = count;
    if (this.title.textContent !== title) this.title.textContent = title;
    if (this.text.textContent !== task) this.text.textContent = task;
    const p = goal?.point;
    this.marker.hidden = !p;
    if (!p) return;
    const x = v.w / 2 + (p.x - v.x) * v.s,
      y = v.h / 2 + (p.y - v.y) * v.s;
    const left = Math.min(v.w - 42, Math.max(42, x)),
      top = Math.min(v.h - 52, Math.max(52, y));
    this.marker.classList.toggle('offscreen', x !== left || y !== top);
    this.marker.style.transform =
      'translate(-50%,-50%) translate(' +
      left +
      'px,' +
      top +
      'px) rotate(' +
      Math.atan2(y - top, x - left) +
      'rad)';
  }
}

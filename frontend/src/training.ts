import { clickToCast, pointMovement } from './key-settings';
import { chapterSteps } from '../../shared/training';
import type { Input } from '../../shared/protocol';
import type { View } from './draw';
import type { Battle } from '../../shared/battle';
import { projectGround, screenOffset } from './render/projection';
import './training.css';

export enum Lesson {
  Map,
  Health,
  Radar,
  Move,
  Attack,
  Aim,
  Skills,
  Dash,
  Awake,
  Shop,
  Board,
}
export let lesson: Lesson | null = null;
const unlock: Record<string, Lesson> = {
  attack: Lesson.Attack,
  q: Lesson.Aim,
  e: Lesson.Skills,
  r: Lesson.Skills,
  ' ': Lesson.Dash,
  t: Lesson.Awake,
  j: Lesson.Attack,
  shift: Lesson.Dash,
  b: Lesson.Shop,
};

export function canPractice(key: string) {
  if (lesson === null) return true;
  return lesson >= (unlock[key] ?? Lesson.Move);
}

export class Training {
  step = Lesson.Map;
  complete = true;
  moved = new Set<string>();
  private panel = document.createElement('aside');
  private halo = document.createElement('div');
  private game = document.getElementById('game')!;
  constructor(private key: (k: string) => string) {
    this.panel.id = 'tutorialCoach';
    this.panel.setAttribute('aria-live', 'polite');
    this.halo.id = 'trainingHalo';
    this.game.append(this.halo, this.panel);
  }
  close() {
    lesson = null;
    this.game.querySelectorAll('.trainingHidden').forEach((el) => el.classList.remove('trainingHidden'));
    delete this.game.dataset.lesson;
    this.panel.remove();
    this.halo.remove();
  }
  render(touch: boolean) {
    const step = this.step;
    lesson = step;
    this.game.dataset.lesson = Lesson[step];
    this.game.querySelector('#stick')!.classList.toggle('trainingHidden', step < Lesson.Move);
    this.game.querySelector('#gearHud')!.classList.toggle('trainingHidden', step < Lesson.Shop);
    this.game
      .querySelectorAll<HTMLElement>('#touch [data-input]')
      .forEach((btn) => btn.classList.toggle('trainingHidden', !canPractice(btn.dataset.input!)));
    const k = this.key;
    const hints = [
      ['认识战场', '现在只看地图。沿道路前进，绕开墙体，草丛可以隐藏行踪。'],
      ['生命与体力', '左上角绿条是生命，蓝条是体力。冲刺、闪避和施放技能都会消耗体力。'],
      ['小地图', '右上角能看到自己、队友和已发现的敌人。留意队友位置，再决定往哪走。'],
      [
        '移动',
        (touch ? '轻点地面或拖动左摇杆' : pointMovement() ? '单击' + k('move') + '定点，按住转向' : '按 ' + Array.from('wasd', k).join(' ')) + '，向上、左、下、右各移动一次。',
      ],
      [
        '普通攻击',
        touch ? '拖动普攻键向任意方向开火。点按或长按可自动攻击射程内的目标。' : '移动鼠标瞄准，再按住 ' + k('j') + ' 攻击。',
      ],
      [
        '瞄准与施放',
        touch ? '拖动「重压」瞄准，松开施放。' : clickToCast()
          ? '按 ' + k('q') + ' 预览范围，移动鼠标瞄准，按' + k('j') + '确认施放。'
          : '按住 ' + k('q') + ' 预览范围，移动鼠标瞄准，松开施放。',
      ],
      [
        '连用技能',
        touch
          ? '分别施放「失重」和大招「引力核心」。'
          : clickToCast() ? '依次选择 ' + k('e') + ' 和 ' + k('r') + '，每次都按' + k('j') + '确认。'
          : '分别按下并松开 ' + k('e') + ' 和 ' + k('r') + '，施放第二技能和大招。',
      ],
      [
        '冲刺与闪避',
        touch
          ? '左摇杆推到圈外冲刺，再点闪避。'
          : '移动时按住 ' + k('shift') + ' 冲刺，再按 ' + k(' ') + ' 闪避。',
      ],
      ['觉醒', (touch ? '点觉醒' : '按 ' + k('t')) + '，重置技能冷却，强化攻击 8 秒。'],
      [
        '装备商店',
        (touch ? '点左上角的商店' : '按 ' + k('b') + ' 打开商店') + '，看看可购买的装备，再关闭商店。',
      ],
      ['本局战绩', touch ? '点下方按钮查看双方击败、阵亡和助攻。' : '按住 Tab 查看双方战绩，松开收起。'],
    ];
    const [title, task] = hints[step];
    const progress =
      step === Lesson.Move
        ? ['w', 'a', 's', 'd']
        : step === Lesson.Skills
          ? ['e', 'r']
          : step === Lesson.Dash
            ? ['shift', ' ']
            : [];
    const labels: Record<string, string> = {
      w: '↑',
      a: '←',
      s: '↓',
      d: '→',
      e: '技能二',
      r: '大招',
      shift: '冲刺',
      ' ': '闪避',
    };
    this.panel.classList.toggle('below', step < Lesson.Move || step === Lesson.Shop);
    const done = this.complete && step >= Lesson.Move;
    this.panel.innerHTML = `<header><b>${step + 1} / ${chapterSteps.basics}</b><strong>${title}</strong><button data-action="tutorialPracticeExit" aria-label="返回教程章节">×</button></header>
    <p>${done ? '已完成，可以继续了。' : task}</p>
    <footer><button data-action="courseSkip">跳过本章</button>${progress.map((id) => `<span class="${this.moved.has(id) ? 'done' : ''}">${touch || step === Lesson.Move ? labels[id] : k(id)}</span>`).join('')}
    ${step === Lesson.Board && !done ? '<button data-action="tutorialPracticeScore">查看战绩</button>' : ''}
    <button data-action="tutorialPracticeNext" ${this.complete ? '' : 'disabled'}>${step === Lesson.Board ? '完成本章' : '下一步 →'}</button></footer>`;
  }

  track(
    match: Battle,
    input: Input,
    before: { x: number; y: number; attack: number; cd: number[]; dash: number },
    keys: string[],
    touch: boolean,
    groundY: number,
  ) {
    if (this.complete) return;
    const f = match.me;
    const dx = f.x - before.x,
      dy = f.y - before.y;
    const step = this.step;
    const previousProgress = this.moved.size;
    if (step === Lesson.Move) {
      // The tutorial teaches screen directions. A single key must not count
      // for both axes simply because the 3D field has an oblique depth axis.
      const intent = groundY === 1 ? { x: input.mx, y: input.my } : projectGround(input.mx, input.my);
      const delta = groundY === 1 ? { x: dx, y: dy } : projectGround(dx, dy);
      if (intent.y < -0.1 && delta.y < -0.1) this.moved.add('w');
      if (intent.x < -0.1 && delta.x < -0.1) this.moved.add('a');
      if (intent.y > 0.1 && delta.y > 0.1) this.moved.add('s');
      if (intent.x > 0.1 && delta.x > 0.1) this.moved.add('d');
      if (this.moved.size === 4) this.complete = true;
    } else if (step === Lesson.Attack) {
      if (f.attack > before.attack + 0.01) this.complete = true;
    } else if (step === Lesson.Aim) {
      if (f.cd[0] > before.cd[0] + 0.1) this.complete = true;
    } else if (step === Lesson.Skills) {
      if (f.cd[1] > before.cd[1] + 0.1) this.moved.add('e');
      if (f.cd[2] > before.cd[2] + 0.1) this.moved.add('r');
      if (this.moved.has('e') && this.moved.has('r')) this.complete = true;
    } else if (step === Lesson.Dash) {
      if (input.sprint && f.sprint && Math.hypot(dx, dy) > 0.15) this.moved.add('shift');
      if (f.dash > before.dash + 0.1) this.moved.add(' ');
      if (this.moved.has('shift') && this.moved.has(' ')) this.complete = true;
    } else if (step === Lesson.Awake && f.awake > 0 && keys.includes('t')) {
      this.complete = true;
    }
    if (this.complete || this.moved.size !== previousProgress) this.render(touch);
  }
  spotlight(view: View, b: Battle) {
    const { w, h, touch } = view,
      step = this.step;
    const tiny = w < 690 || h < 510,
      scale = w < 690 ? 0.65 : tiny ? 0.76 : 1;
    const n = (tiny ? 102 : 135) * scale;
    const box = (x: number, y: number, width: number, height: number, round = false) => {
      const el = this.halo;
      el.hidden = false;
      Object.assign(el.style, {
        left: x - 6 + 'px',
        top: y - 6 + 'px',
        width: width + 12 + 'px',
        height: height + 12 + 'px',
        borderRadius: round ? '50%' : '16px',
      });
    };
    this.halo.hidden = step === Lesson.Map || step === Lesson.Board || (this.complete && step >= Lesson.Move);
    if (this.halo.hidden) return;
    if (step === Lesson.Health) return box(16 * scale, 16 * scale, 232 * scale, 91 * scale);
    if (step === Lesson.Radar) return box(w - 18 * scale - n, (tiny ? 85 : 69) * scale, n, n);

    let target = step === Lesson.Shop ? '#shopToggle' : '';
    if (touch && step === Lesson.Dash && !this.moved.has('shift')) target = '#stick';
    if (touch && !target) {
      const control =
        step === Lesson.Skills && this.moved.has('e')
          ? 'r'
          : Object.keys(unlock).find((k) => unlock[k] === step && k !== 'j' && k !== 'shift');
      target = control ? '#touch [data-input="' + control + '"]' : '#stick';
    }
    if (target) {
      const rect = this.game.querySelector(target)!.getBoundingClientRect();
      if (!rect.width) this.halo.hidden = true;
      else box(rect.left, rect.top, rect.width, rect.height, Math.abs(rect.width - rect.height) < 5);
    } else if (step >= Lesson.Aim && step <= Lesson.Awake) {
      const width = (w < 690 ? 106 : 118) * scale;
      const index = step === Lesson.Aim ? 0 : step === Lesson.Skills ? 1 : step === Lesson.Dash ? 3 : 4;
      box(
        w / 2 + width * (index - 2.5),
        h - 83 * scale,
        width * (step === Lesson.Skills ? 2 : 1) - 8 * scale,
        62 * scale,
      );
    } else {
      const r = Math.min(112, h * 0.2);
      const offset = screenOffset(view, b.me);
      box(w / 2 + offset.x - r, h / 2 + offset.y - r, r * 2, r * 2, true);
    }
  }
}

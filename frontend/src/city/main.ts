import { bridgeNames, onBridge } from '../../../shared/city/map';
import {
  orders,
  available,
  carried,
  finished,
  hz,
  idle,
  match,
  maxTicks,
  step,
  switchBridge,
  waitFor,
  type Difficulty,
  type Input,
} from '../../../shared/city/match';
import { createView } from '../render/city/view';
import { bindCameraPan, CameraPan } from '../render/camera-pan';
import { groundScale, stickVector } from '../render/projection';
const el = (id: string) => document.getElementById(id)!;
const canvas = document.querySelector('canvas')!,
  view = createView(canvas);
const pan = new CameraPan();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const help = document.querySelector('dialog')!,
  select = el('level') as HTMLSelectElement,
  order = el('order') as HTMLSelectElement,
  size = el('size') as HTMLSelectElement;
for (const name of orders) order.add(new Option(name));
let s = match(),
  started = false,
  paused = false,
  follow = false,
  blocked = false;
let wire = false,
  pointer = { x: innerWidth / 2, y: innerHeight / 2 };
window.onpointermove = (e) => {
  pointer = { x: e.clientX, y: e.clientY };
};
function toggleWire() {
  wire = !wire;
  document.body.classList.toggle('wire', wire);
  label('wire', wire ? '恢复彩色' : '切换线稿');
}
el('wire').onclick = toggleWire;
let input: Input = { ...idle },
  dx = 0,
  dy = 0,
  pressed = false;
const keys = new Set<string>();
const canAct = () => started && !paused && !blocked && !help.open && !finished(s) && !s.players[0].dead;
let target: { x: number; y: number } | undefined;
bindCameraPan(canvas, () => canAct() && follow ? pan : undefined);
function label(id: string, msg: string) {
  const item = el(id);
  if (item.textContent !== msg) item.textContent = msg;
}
function hud() {
  const p = s.players[0],
    tower = carried(s, p),
    a = available(s, p);
  const secs = Math.ceil((maxTicks - s.tick) / hz),
    bridge = Math.ceil((s.switchAt - s.tick) / hz);
  label('time', [Math.floor(secs / 60), secs % 60].map((n) => String(n).padStart(2, '0')).join(':'));
  label('blue', String(s.scores[0]));
  label('red', String(s.scores[1]));
  label(
    'status',
    paused
      ? '已暂停'
      : s.tick < s.until
        ? s.notice
        : bridgeNames[s.mode] + '　' + bridge + ' 秒后' + (bridge <= 5 ? '切换至 ' + bridgeNames[s.next] : '变轨'),
  );
  const use = tower ? '放下' : !a ? '互动' : waitFor(p, a) ? (a.team ? '夺塔' : '抢回') : '搬塔';
  label('use', use);
  label('dash', tower ? '牵引中' : p.dash ? Math.ceil(p.dash / hz) + 's' : '冲刺');
  label(
    'towers',
    s.towers
      .map(
        (o, i) =>
          (i < 2 ? '蓝' : '红') +
          (i % 2 ? '下' : '上') +
          ' ' +
          (o.back
            ? (o.stolen ? '扣留' : '返场') + Math.ceil(o.back / hz)
            : o.down
              ? '停机'
              : o.scoreTime
                ? '占领'
                : o.stolen
                  ? '被夺'
                  : o.carrier < 0
                    ? '驻守'
                    : '移动'),
      )
      .join('　'),
  );
  label(
    'hint',
    !started
      ? '你在左上方 · 搬蓝塔到右岸，或偷红塔回家'
      : p.dead
        ? '阵亡 · ' + Math.ceil(p.dead / hz) + ' 秒后复活'
        : tower?.scoreTime
          ? '守在圈中，等待得分'
          : tower
            ? tower.stolen
              ? '回左岸金圈 · 守住 5 秒'
              : '进右岸部署圈 · 守住 8 秒'
            : a
              ? waitFor(p, a)
                ? '长按 F ' + use + ' · ' + waitFor(p, a) / hz + ' 秒'
                : '按 F 搬塔  →  右岸部署 +2'
              : onBridge(p.x)
                ? '沿桥左右移动'
                : '击停红塔 · 长按 F 夺塔回家',
  );
}
function clear() {
  keys.clear();
  pan.reset();
  target = undefined;
  for (const [id, holder] of captures) {
    if (holder.hasPointerCapture(id)) holder.releasePointerCapture(id);
  }
  captures.clear();
  dx = dy = 0;
  input = { ...idle };
  pressed = false;
  el('knob').style.transform = '';
}
function pause(value: boolean) {
  paused = value;
  clear();
  label('pause', paused ? '继续' : '暂停');
}
function launch(level: Difficulty) {
  started = true;
  el('pause').hidden = false;
  label('pause', '暂停');
  follow = true;
  label('zoom', '全景');
  s = match(level, crypto.getRandomValues(new Uint32Array(1))[0], size.value === '5' ? 5 : 3);
  acc = 0;
  order.selectedIndex = 0;
  pause(false);
  document.body.classList.add('play');
  el('towers').hidden = el('touch').hidden = false;
  el('switch').hidden = level !== 'practice';
  size.hidden = select.hidden = true;
  order.hidden = level === 'practice';
  label('start', '重开');
  el('start').classList.remove('primary');
}
function menu() {
  help.close();
  el('pause').hidden = true;
  started = false;
  follow = false;
  label('zoom', '跟随');
  s = match();
  pause(false);
  select.hidden = size.hidden = false;
  order.hidden = true;
  document.body.classList.remove('play');
  el('towers').hidden = el('switch').hidden = el('touch').hidden = true;
  label('start', '开始试玩');
  el('start').classList.add('primary');
}
function begin() {
  launch(select.value === 'practice' ? 'practice' : select.value === 'normal' ? 'normal' : 'easy');
}
el('start').onclick = begin;
el('reset').onclick = menu;
el('switch').onclick = () => {
  if (!paused && s.level === 'practice') switchBridge(s);
};
el('zoom').onclick = () => {
  pan.reset();
  follow = !follow;
  label('zoom', follow ? '全景' : '跟随');
};
el('pause').onclick = () => {
  if (started) pause(!paused);
};
el('rules').onclick = () => {
  clear();
  label('title', '潮汐双港 · 玩法');
  help.showModal();
};
el('close').onclick = () => help.close();
help.onclose = () => {
  if (finished(s)) menu();
};
window.onblur = () => {
  if (started && !finished(s)) pause(true);
  else clear();
};
window.onkeydown = (e) => {
  if (e.code === 'F8') {
    e.preventDefault();
    if (e.repeat) return;
    blocked = !blocked;
    clear();
    document.body.style.visibility = blocked ? 'hidden' : '';
    document.documentElement.style.background = blocked ? 'black' : '';
    return;
  }
  if (blocked) return;
  if (help.open || e.target instanceof HTMLSelectElement) return;
  if (['KeyP', 'Escape'].includes(e.code) && !e.repeat && started) {
    pause(!paused);
    return;
  }
  if (e.code === 'KeyB' && !e.repeat) {
    toggleWire();
    return;
  }
  if (e.code === 'KeyV') keys.add(e.code);
  if (
    ![
      'Space',
      'KeyF',
      'KeyA',
      'KeyW',
      'KeyS',
      'KeyD',
      'ShiftLeft',
      'ShiftRight',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
    ].includes(e.code)
  )
    return;
  e.preventDefault();
  if (e.repeat) return;
  if (!started) begin();
  if (!canAct()) return;
  if (e.code === 'KeyF') pressed = true;
  keys.add(e.code);
};
window.onkeyup = (e) => keys.delete(e.code);
for (const list of [select, size, order]) list.onchange = () => list.blur();
const captures = new Map<number, HTMLElement>();
function capture(holder: HTMLElement, event: PointerEvent) {
  if (!canAct() || event.button !== 0 || [...captures.values()].includes(holder)) return false;
  holder.setPointerCapture(event.pointerId);
  captures.set(event.pointerId, holder);
  return true;
}
function releasePointer(holder: HTMLElement, done: () => void) {
  const end = (e: PointerEvent) => {
    if (captures.get(e.pointerId) !== holder) return;
    captures.delete(e.pointerId);
    done();
  };
  holder.onlostpointercapture = holder.onpointercancel = holder.onpointerup = end;
}
function bind(id: string, field: 'use' | 'attack' | 'dash') {
  const b = el(id);
  b.onpointerdown = (e) => {
    if (!capture(b, e)) return;
    input[field] = true;
    if (field === 'use') pressed = true;
  };
  releasePointer(b, () => {
    input[field] = false;
  });
}
bind('use', 'use');
bind('fire', 'attack');
bind('dash', 'dash');
const stick = el('stick');
stick.onpointermove = (e) => {
  if (captures.get(e.pointerId) !== stick) return;
  const r = stick.getBoundingClientRect(),
    x = e.clientX - r.left - r.width / 2,
    y = e.clientY - r.top - r.height / 2;
  const size = Math.hypot(x, y);
  dx = size > 7 ? x / size : 0;
  dy = size > 7 ? y / size : 0;
  el('knob').style.transform = 'translate(' + dx * 30 + 'px,' + dy * 30 + 'px)';
};
stick.onpointerdown = (e) => {
  if (capture(stick, e)) stick.onpointermove?.(e);
};
releasePointer(stick, () => {
  dx = dy = 0;
  el('knob').style.transform = '';
});
canvas.onpointermove = (e) => {
  if (captures.get(e.pointerId) === canvas) target = { x: e.clientX, y: e.clientY };
};
canvas.onpointerdown = (e) => {
  if (e.pointerType !== 'touch' && capture(canvas, e)) canvas.onpointermove?.(e);
};
releasePointer(canvas, () => { target = undefined; });
let last = performance.now(),
  acc = 0;
function frame(now: number) {
  const active = started && !paused && !help.open && !blocked && !finished(s);
  if (active) {
    acc += Math.min(0.2, (now - last) / 1000) * hz;
    const held = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
    while (acc >= 1) {
      const movement = stickVector(
        dx + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'),
        dy + held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp'),
        groundScale,
      );
      const dead = s.players[0].dead;
      step(s, {
        order: order.selectedIndex,
        ...movement,
        use: pressed || input.use || keys.has('KeyF'),
        attack: input.attack || !!target || keys.has('Space'),
        aim: target && view.point(target.x, target.y),
        dash: input.dash || !!held('ShiftLeft', 'ShiftRight'),
      });
      if (!dead && s.players[0].dead) clear();
      pressed = false;
      acc--;
      if (finished(s)) {
        clear();
        label(
          'title',
          (s.scores[0] === s.scores[1] ? '平局' : s.scores[0] > s.scores[1] ? '蓝方胜利' : '红方胜利') +
            '　' +
            s.scores.join(' ∶ '),
        );
        help.showModal();
        break;
      }
    }
  }
  last = now;
  if (!blocked) {
    view.draw(s, follow, wire, keys.has('KeyV') ? pointer : undefined, pan.sample(now, reduced.matches));
    hud();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

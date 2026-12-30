import { carried, type Dispatch } from '../../../shared/dispatch/match';
import type { Input } from '../../../shared/input';
import type { Point } from '../../../shared/battle';
import { floor, offices, rules, offset } from '../../../shared/dispatch/map';
import { postMap } from '../render/dispatch';
import { display } from '../render/display';
import { configure, standard, wire } from '../render/brush';
import styles from './panel.css?inline';

export const instructions = `<div class="postGuide">
<p><strong>15 局抢 8，每局换边。</strong> 开场只有一份真件，随机刷在进攻方一座站里。两队都能抢。把真件送进敌站，守住 ${rules.fuse} 秒让它爆炸就赢。85 秒内未投递，初始防守方赢。</p>
<h3>先看路线，再动手</h3>
<p><b>M</b> 查看两层。每轮同号门相通，走进门按 <b>F</b>。传送后保护 0.6 秒，攻击会解除，2 秒后可再次过门。所有站都在地上。</p>
<p><b>WASD</b> 移动，鼠标普攻，<b>Q E R</b> 放技能，<b>Shift</b> 冲刺，空格闪避。<b>B</b> 购买装备，升级与装备跨回合保留。</p>
<h3>接件、退件和截获</h3>
<p>靠近自动拾取，<b>X</b> 传给近处队友，空手按 X 向身边的队友要件。<b>G</b> 丢到地上，敌人也能捡。在敌站站定长按 <b>F 2 秒</b> 投递。收件方可长按 <b>H 2 秒</b> 拒收，或长按 <b>F 5 秒</b> 拆除（有拆弹工具只需 2 秒）。移动或受打断会重置进度。拆除只解除引爆并让你拿到真件，双方继续争夺。</p>
<p>拒收后暂停引爆，快递以基础移速的 75% 原路返回。护送方按 <b>F</b> 接管，另一方靠近截获。退回站内重新倒数 ${rules.returnFuse} 秒，退回野外缴获点就落地。超时后只完成最后一趟运输或倒数，不能再拒收。</p>
<p>空手按 <b>V</b> 制造假件，每人整场仅一次。假件能模拟投递。敌方只看到两层重叠的黄色问号，缴获后才能分辨。</p>
</div>`;
let sentRefuse = false;
let pass = false,
  fake = false,
  refuse = false,
  use = false,
  open = false,
  prep = false;
let hud: HTMLElement,
  atlas: HTMLElement,
  transfer: HTMLButtonElement,
  make: HTMLButtonElement,
  deny: HTMLButtonElement,
  caption: HTMLElement;
let maps: CanvasRenderingContext2D[] = [];
export function resetPost() {
  sentRefuse = pass = fake = refuse = use = open = prep = false;
  if (hud) hud.hidden = true;
}
export function postInput(input: Input, b: Dispatch) {
  if (fake) input.keys.push('postFake');
  if (pass) input.keys.push('postPass');
  if (use) input.keys.push('postUse');
  if (refuse && !sentRefuse) input.keys.push('postRefuse');
  sentRefuse = refuse;
  input.interact ||= refuse;
  if (floor(b.me)) {
    const project = (p: Point | null) => (p ? { x: p.x - offset, y: p.y } : null);
    input.aim = project(input.aim);
    input.casts = Object.fromEntries(
      Object.entries(input.casts).map(([k, p]) => [k, k === 'strike' ? p : project(p)]),
    );
  }
  pass = fake = use = false;
}
function set(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}
export function installPost(active: () => boolean) {
  const style = document.createElement('style');
  style.textContent = styles;
  if (import.meta.env.MODE === 'dispatch') document.documentElement.dataset.postPreview = '';
  document.head.appendChild(style);
  hud = document.createElement('div');
  hud.id = 'postal';
  hud.hidden = true;
  hud.innerHTML = `<div id="postTools">
 <button id="postAtlas">M 双层地图</button><button id="postFake">V 假件 ×1</button>
 <button id="postPass" hidden>X 传件</button><button id="postDeny" hidden>按住 H 拒收</button></div>
 <section id="postalMap" hidden><header><strong>零点邮区</strong><span></span><button aria-label="收起地图">收起 M</button></header>
 <div class="postSheets">
 <div><b>01　地上 · 快递站</b><canvas width="640" height="640" aria-label="地上地图"></canvas></div>
 <div><b>02　地下 · 转运线</b><canvas width="640" height="640" aria-label="地下地图"></canvas></div>
 </div>
 <footer><b>同号门相通 · 按 F 穿越</b>　<span>◆ 快递　？敌方信号</span>　B 购买装备</footer>
 </section>`;
  document.getElementById('game')!.append(hud);
  atlas = hud.querySelector('#postalMap')!;
  caption = atlas.querySelector('header span')!;
  maps = Array.from(atlas.querySelectorAll('canvas'), (node) => node.getContext('2d')!);
  make = hud.querySelector('#postFake')!;
  deny = hud.querySelector('#postDeny')!;
  deny.onpointerdown = (e) => {
    deny.setPointerCapture(e.pointerId);
    refuse = true;
  };
  deny.onlostpointercapture = () => {
    refuse = false;
  };
  make.onclick = () => {
    fake = true;
  };
  transfer = hud.querySelector<HTMLButtonElement>('#postPass')!;
  transfer.onclick = () => {
    pass = true;
  };
  hud.querySelector<HTMLButtonElement>('#postAtlas')!.onclick = () => {
    open = !open;
  };
  atlas.querySelector('button')!.onclick = () => {
    open = false;
  };
  document.getElementById('interact')!.addEventListener('pointerdown', () => {
    if (active()) use = true;
  });
  window.addEventListener('keydown', (e) => {
    if (
      !active() ||
      e.repeat ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      (e.target as HTMLElement).closest('input,textarea')
    )
      return;
    switch (e.key.toLowerCase()) {
      case 'm':
        open = !open;
        break;
      case 'x':
        if (!prep) pass = true;
        break;
      case 'v':
        if (!prep) fake = true;
        break;
      case 'h':
        if (!prep) refuse = true;
        break;
      case 'f':
        if (!prep) use = true;
        break;
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key.toLowerCase() === 'h') refuse = false;
  });
  window.addEventListener('blur', resetPost);
}
export function updatePost(b: Dispatch, clock: number) {
  const f = b.me,
    s = b.post.players[f.id],
    task = b.bombAction(f),
    gate = b.door(f);
  if (!!clock !== prep) {
    prep = !!clock;
    open = prep;
    refuse = use = pass = fake = false;
  }
  const touch = document.getElementById('interact')!;
  if (!task) {
    const pickup = b.available(f, true)[0];
    touch.hidden = !!clock || f.dead || (!pickup && gate < 0);
    if (!touch.hidden) set(touch, pickup ? (pickup.transit ? '接管' : '拾取') : '穿门 ' + (gate + 1));
  }
  hud.hidden =
    display.black ||
    !!b.rank ||
    !document.getElementById('store')!.hidden ||
    !document.getElementById('liveBoard')!.hidden;
  if (hud.hidden) return;
  make.disabled = s.used || !!carried(b, f) || !!clock || !!b.pauseRound || f.dead;
  const mate = b.relay(f);
  transfer.hidden = !!clock || !!b.pauseRound || f.dead || !mate;
  if (mate) set(transfer, carried(b, f) ? 'X 传给' + mate.name : 'X 向' + mate.name + '要件');
  set(make, s.used ? '假件已用' : 'V 假件 ×1');
  deny.hidden = !task || task.name === '投递' || !b.post.seconds;
  if (!deny.hidden) set(deny, '按住 H 拒收 ' + rules.refuse + 's');
  atlas.hidden = !open || !!b.pauseRound;
  if (atlas.hidden) return;
  const role = b.attacking === f.team ? '进攻' : '防守';
  const brief = clock
    ? '准备 ' + Math.ceil(clock) + 's  ·  ' + role + '  ·  ' + offices[b.post.initial].label + ' 站出件'
    : role + '  ·  ' + (floor(f) ? '地下' : '地上') + '  ·  ' + Math.ceil(b.post.seconds) + 's';
  set(caption, brief);
  maps.forEach((c, l) => {
    configure(c, display.wire ? wire : standard);
    c.setTransform(2, 0, 0, 2, 0, 0);
    postMap(c, b, f, l, 320);
  });
}

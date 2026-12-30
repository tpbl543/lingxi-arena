import { carried, type Dispatch } from '../../../shared/dispatch/match';
import type { Input } from '../../../shared/input';
import type { Point } from '../../../shared/battle';
import { floor, offices, rules, offset } from '../../../shared/dispatch/map';
import { touchDevice } from '../control-profile';
import { keyLabel } from '../key-settings';
import { postMap } from '../render/dispatch';
import { display } from '../render/display';
import { configure, standard, wire } from '../render/brush';
import styles from './panel.css?inline';

function shortcut(action: string, label: string) {
  return touchDevice ? label : keyLabel(action) + ' ' + label;
}
let active = () => false;
let sentRefuse = false;
let pass = false,
  fake = false,
  keyRefuse = false,
  touchRefuse = false,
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
  sentRefuse = pass = fake = keyRefuse = touchRefuse = use = open = prep = false;
  if (hud) hud.hidden = true;
}
export function postInput(input: Input, b: Dispatch) {
  const refuse = keyRefuse || touchRefuse;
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
export function postKey(key: string, down: boolean) {
  if (!down) {
    if (key === 'h') keyRefuse = false;
    return;
  }
  if (!active()) return;
  if (key === 'm') open = !open;
  if (prep) return;
  if (key === 'x') pass = true;
  if (key === 'v') fake = true;
  if (key === 'h') keyRefuse = true;
  if (key === 'f') use = true;
}
export function installPost(isActive: () => boolean) {
  active = isActive;
  const style = document.createElement('style');
  style.textContent = styles;
  if (import.meta.env.MODE === 'dispatch') document.documentElement.dataset.postPreview = '';
  document.head.appendChild(style);
  hud = document.createElement('div');
  hud.id = 'postal';
  hud.hidden = true;
  hud.innerHTML = `<div id="postTools">
 <button id="postAtlas"></button><button id="postFake"></button>
 <button id="postPass" hidden></button><button id="postDeny" hidden></button></div>
 <section id="postalMap" hidden><header><strong>零点邮区</strong><span></span><button aria-label="收起地图"></button></header>
 <div class="postSheets">
 <div><b>01　地上 · 快递站</b><canvas width="640" height="640" aria-label="地上地图"></canvas></div>
 <div><b>02　地下 · 转运线</b><canvas width="640" height="640" aria-label="地下地图"></canvas></div>
 </div>
 <footer><b></b><span>◆ 快递　？敌方信号</span><div></div></footer>
 </section>`;
  document.getElementById('game')!.append(hud);
  atlas = hud.querySelector('#postalMap')!;
  caption = atlas.querySelector('header span')!;
  maps = Array.from(atlas.querySelectorAll('canvas'), (node) => node.getContext('2d')!);
  make = hud.querySelector('#postFake')!;
  deny = hud.querySelector('#postDeny')!;
  deny.onpointerdown = (e) => {
    deny.setPointerCapture(e.pointerId);
    touchRefuse = true;
  };
  deny.onlostpointercapture = () => {
    touchRefuse = false;
  };
  make.onclick = () => {
    fake = true;
  };
  transfer = hud.querySelector<HTMLButtonElement>('#postPass')!;
  transfer.onclick = () => {
    pass = true;
  };
  const toggle = hud.querySelector<HTMLButtonElement>('#postAtlas')!;
  const close = atlas.querySelector('button')!;
  const gate = atlas.querySelector<HTMLElement>('footer b')!;
  const shop = atlas.querySelector<HTMLElement>('footer div')!;
  function refreshLabels() {
    set(toggle, shortcut('m', '双层地图'));
    set(close, shortcut('m', '收起'));
    set(gate, '同号门相通 · ' + shortcut('f', '穿门'));
    set(shop, shortcut('b', '购买装备'));
  }
  refreshLabels();
  window.addEventListener('controls-changed', refreshLabels);
  toggle.onclick = () => {
    open = !open;
  };
  close.onclick = () => {
    open = false;
  };
  document.getElementById('interact')!.addEventListener('pointerdown', () => {
    if (active()) use = true;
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
    sentRefuse = keyRefuse = touchRefuse = use = pass = fake = false;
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
  if (mate) set(transfer, shortcut('x', carried(b, f) ? '传给' + mate.name : '向' + mate.name + '要件'));
  set(make, s.used ? '假件已用' : shortcut('v', '假件 ×1'));
  deny.hidden = !task || task.name === '投递' || !b.post.seconds;
  if (!deny.hidden) set(deny, '按住 ' + shortcut('h', '拒收') + ' ' + rules.refuse + 's');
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

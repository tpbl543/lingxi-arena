import type { Battle } from '../../shared/battle';
import { equipment, gearPrice, gearLimit, canBuy, utilityKeys, utilityIndex } from '../../shared/tactics';
import { shopSections } from './render/equipment';
import './shop.css';

export function buildShop(
  b: Battle,
  touch: boolean,
  keyLabel: (key: string) => string,
  buy: (i: number) => void,
) {
  const goods = document.getElementById('goods')!;
  const preview = document.getElementById('itemPreview')!;
  const confirm = document.getElementById('confirmBuy') as HTMLButtonElement;
  const buttons = new Map<number, HTMLButtonElement>();
  let current = -1;
  let last = '';
  let twoStep = touch;
  function permitted(i: number) {
    return i >= 0 && !b.pauseRound && !b.rank && canBuy(b.mode, b.me, i);
  }
  function refresh() {
    const f = b.me;
    const key = [current, twoStep, f.gold, f.dead, !!b.pauseRound, b.rank, ...f.gear].join('/');
    if (key === last) return;
    last = key;
    for (const [i, btn] of buttons) {
      const full = f.gear[i] >= gearLimit(i);
      btn.setAttribute('aria-pressed', String(i === current));
      btn.classList.toggle('owned', full);
      btn.classList.toggle('unavailable', !permitted(i));
      btn.querySelector('em')!.textContent = full ? '已满' : String(gearPrice(f, i));
      btn.querySelector('small')!.textContent = f.gear[i] ? '×' + f.gear[i] : '';
    }
    const item = equipment[current];
    confirm.hidden = !twoStep || !item;
    confirm.disabled = !permitted(current);
    if (!item) {
      preview.textContent = twoStep ? '点选装备查看效果，再确认购买' : '悬停查看效果，点击购买';
      return;
    }
    const price = gearPrice(f, current);
    const limit = gearLimit(current);
    const status =
      f.gear[current] >= limit
        ? '已满'
        : f.dead
          ? '复活后购买'
          : b.rank || b.pauseRound
            ? (b.rank ? '对局结束' : '回合结束')
            : f.gold < price
              ? '还差 ' + (price - f.gold)
              : '价格 ' + price;
    // Reuse the selected tile's artwork, including its category tint.
    const tile = buttons.get(current)!;
    preview.style.setProperty('--category', tile.parentElement!.style.getPropertyValue('--category'));
    preview.innerHTML =
      '<h3>' +
      item.name +
      '</h3><p>' +
      item.desc +
      '</p><b>' +
      status +
      '</b><p>已持有 ' +
      f.gear[current] +
      ' / ' +
      limit +
      '</p>';
    preview.prepend(tile.querySelector('svg')!.cloneNode(true));
    confirm.textContent = permitted(current) ? '购买 · ' + price : status;
  }
  function select(i: number) {
    current = i;
    refresh();
  }
  goods.replaceChildren();
  for (const section of shopSections) {
    const group = document.createElement('section');
    group.style.setProperty('--category', section.color);
    const title = document.createElement('h3');
    title.textContent = section.title;
    group.append(title);
    for (const { id: i, icon } of section.items) {
      const item = equipment[i];
      if (item.mode && item.mode !== b.mode) continue;
      const btn = document.createElement('button');
      btn.dataset.buy = String(i);
      btn.innerHTML = icon + '<b></b><em></em><small></small>';
      const shortcut = touch ? undefined : utilityKeys.find((key) => utilityIndex(key) === i);
      btn.querySelector('b')!.textContent = item.name + (shortcut ? ' · ' + keyLabel(shortcut) : '');
      btn.onpointerenter = (e) => {
        if (e.pointerType === 'mouse') select(i);
      };
      btn.onfocus = () => select(i);
      btn.onpointerdown = (e) => {
        twoStep = touch || e.pointerType !== 'mouse';
      };
      btn.onclick = () => {
        select(i);
        if (!twoStep && permitted(i)) buy(i);
      };
      buttons.set(i, btn);
      group.append(btn);
    }
    if (group.childElementCount > 1) goods.append(group);
  }
  confirm.onclick = () => {
    if (!twoStep || !permitted(current)) return;
    buy(current);
    select(-1);
  };
  return { refresh, reset: () => select(-1) };
}

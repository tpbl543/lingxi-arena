import type { Battle } from '../../shared/battle';
import type { refundable } from '../../shared/shop';
import { equipment, gearPrice, gearLimit, canBuy, utilityKeys, utilityIndex } from '../../shared/tactics';
import { shopSections } from './render/equipment';
import './shop.css';

type Refund = ReturnType<typeof refundable>;

export function buildShop(
  b: Battle,
  touch: boolean,
  keyLabel: (key: string) => string,
  buy: (i: number) => void,
) {
  const store = document.getElementById('store')!;
  const goods = document.getElementById('goods')!;
  const preview = document.getElementById('itemPreview')!;
  const actions = document.getElementById('shopActions')!;
  const refund = document.getElementById('refundBuy') as HTMLButtonElement;
  const confirm = document.getElementById('confirmBuy') as HTMLButtonElement;
  const buttons = new Map<number, HTMLButtonElement>();
  let current = -1;
  let last = '';
  let twoStep = touch;
  let receipt: Refund;
  function permitted(i: number) {
    return i >= 0 && !b.pauseRound && !b.rank && canBuy(b.mode, b.me, i);
  }
  function placeRefund() {
    // Only the host-approved top receipt can be undone. Keep one action even
    // when the player is inspecting or purchasing a different item.
    const tile = receipt && buttons.get(receipt.item)?.parentElement;
    const target = !twoStep && tile ? tile : actions;
    if (target !== refund.parentElement) target.append(refund);
    actions.hidden = !twoStep;
    refund.hidden = !b.refunds || (!twoStep && !tile);
    refund.disabled = !receipt;
    const text = twoStep ? '撤回上次' : '撤回';
    refund.textContent = text;
    if (receipt) {
      const amount = document.createElement('span');
      amount.textContent = '+' + receipt.price;
      refund.append(amount);
    }
    const hint = receipt
      ? '撤回' + equipment[receipt.item].name + '，退回 ' + receipt.price
      : '购买成功后 1 秒内可在商店撤回';
    if ((refund.dataset.wireTitle ?? refund.title) !== hint) refund.title = hint;
    refund.setAttribute('aria-label', receipt ? text + ' · ' + equipment[receipt.item].name + ' +' + receipt.price : text);
  }
  function render() {
    const f = b.me;
    const key = [current, twoStep, receipt?.item, receipt?.price, f.gold, f.dead, !!b.pauseRound, b.rank, ...f.gear].join('/');
    if (key === last) return;
    last = key;
    placeRefund();
    for (const [i, btn] of buttons) {
      const full = f.gear[i] >= gearLimit(i);
      btn.setAttribute('aria-pressed', String(i === current));
      btn.classList.toggle('owned', full);
      btn.classList.toggle('unavailable', !permitted(i));
      btn.querySelector('em')!.textContent = full ? '已满' : String(gearPrice(f, i));
      btn.querySelector('small')!.textContent = f.gear[i] ? '×' + f.gear[i] : '';
    }
    const item = equipment[current];
    confirm.disabled = !permitted(current);
    confirm.textContent = '确认购买';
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
    preview.style.setProperty('--category', tile.closest('section')!.style.getPropertyValue('--category'));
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
    if (confirm.disabled) confirm.textContent = status;
  }
  function select(i: number) {
    if (current !== i) preview.parentElement!.scrollTop = 0;
    current = i;
    render();
  }
  store.classList.toggle('touchShop', touch);
  // Detach the reusable button before dropping the previous match's tiles.
  actions.append(refund);
  goods.replaceChildren();
  for (const section of shopSections) {
    const group = document.createElement('section');
    group.style.setProperty('--category', section.color);
    const title = document.createElement('h3');
    title.textContent = section.title;
    group.append(title);
    for (const { id: i, icon } of section.items) {
      const item = equipment[i];
      if (item.mode && item.mode !== (b.mode==='dispatch'?'bomb':b.mode)) continue;
      const tile = document.createElement('div');
      tile.className = 'gearTile';
      const btn = document.createElement('button');
      btn.dataset.buy = String(i);
      btn.innerHTML = icon + '<b></b><span><em></em><small></small></span>';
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
      tile.append(btn);
      group.append(tile);
    }
    if (group.childElementCount > 1) goods.append(group);
  }
  confirm.onclick = () => {
    if (!twoStep || !permitted(current)) return;
    buy(current);
    select(-1);
  };
  return {
    refresh(latest: Refund) {
      receipt = latest;
      render();
    },
    reset() {
      receipt = undefined;
      select(-1);
    },
  };
}

import type { Battle } from '../../shared/battle';
import { bridgeNames } from '../../shared/city/map';
import { carryingCity, cityTarget, holdFor, orders, cityRules } from '../../shared/city/objectives';
import './city-hud.css';

const hud=document.querySelector<HTMLElement>('#cityHud')!;
const status=hud.querySelector('span')!;
const order=hud.querySelector('select')!;
const change=hud.querySelector('button')!;
const action=document.querySelector<HTMLButtonElement>('#interact')!;
const hold = hud.querySelector<HTMLElement>('#cityHold')!;
const caption = hold.querySelector('label')!;
const bar = hold.querySelector('progress')!;
const seconds = (n: number) => (Math.ceil(n * 10 - 1e-8) / 10).toFixed(1) + ' 秒';

function showHold(message: string, duration = 0, elapsed = 0) {
  hold.hidden = !message;
  if (!message) return;
  if (caption.textContent !== message) caption.textContent = message;
  bar.hidden = !duration;
  if (duration) {
    if (bar.max !== duration) bar.max = duration;
    if (bar.value !== elapsed) bar.value = elapsed;
  }
}
for(const [i,name] of orders.entries()) order.add(new Option(name,String(i)));
export function updateCityHud(b:Battle,spectator:boolean,clock:number,key:string,send:(key:string)=>void) {
  const c=b.city;
  hud.hidden=!c;
  if(!c)return;
  const me=b.me;
  const left=Math.ceil(c.switchAt-b.time);
  const warning=left<=cityRules.warning?' → '+bridgeNames[c.next]:'';
  const active = !spectator && !clock && !me.dead;
  const t=carryingCity(b,me),target=t || !active ? undefined : cityTarget(b,me);
  const locked = active && !t && !target ? cityTarget(b, me, 'protected') : undefined;
  const player = c.players[me.id];
  const need=target?holdFor(target,me):0;
  const verb=t?'放下':need?(target?.stolen?'抢回':'夺塔'):target?.stolen?'接塔':target?'搬塔':'互动';
  const elapsed = target && player.focus === target.id ? player.hold : 0;
  const remaining = need - elapsed;
  const tip = need ? '\n' + seconds(remaining) : '';
  action.hidden = !active || (!t && !target && !player.pressed);
  if (locked) {
    showHold('防夺保护 ' + seconds(locked.lock) + ' · 击停即解除');
  } else if (target && need) {
    if (target.down && target.down + 1e-8 < remaining) showHold('即将修复，剩余时间不足以夺塔');
    else showHold((elapsed ? verb + '中' : '长按' + verb) + ' · ' + seconds(remaining), need, elapsed);
  } else showHold('');
  const text=bridgeNames[c.mode]+' '+left+' 秒'+warning+(action.hidden || (!target && !t) ? '' : '　'+key+' '+verb);
  if(status.textContent!==text)status.textContent=text;
  if(action.textContent!==verb+tip)action.textContent=verb+tip;
  order.hidden=spectator||!b.fighters.some(f=>!f.human&&f.team===me.team);
  change.hidden=b.online;
  order.disabled=change.disabled=!!clock||me.dead;
  if(document.activeElement!==order)order.value=String(c.orders[me.team]);
  if(!order.onchange) {
    order.onchange=()=>{send('cityOrder'+order.value);order.blur()};
    change.onclick=()=>{send('citySwitch');change.blur()};
  }
}

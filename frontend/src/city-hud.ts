import type { Battle } from '../../shared/battle';
import { bridgeNames } from '../../shared/city/map';
import { carryingCity, cityTarget, holdFor, orders, cityRules } from '../../shared/city/objectives';
import './city-hud.css';

const hud=document.querySelector<HTMLElement>('#cityHud')!;
const status=hud.querySelector('span')!;
const order=hud.querySelector('select')!;
const change=hud.querySelector('button')!;
const action=document.querySelector<HTMLButtonElement>('#interact')!;
for(const [i,name] of orders.entries()) order.add(new Option(name,String(i)));
export function updateCityHud(b:Battle,spectator:boolean,clock:number,key:string,send:(key:string)=>void) {
  const c=b.city;
  hud.hidden=!c;
  if(!c)return;
  const me=b.me;
  const left=Math.ceil(c.switchAt-b.time);
  const warning=left<=cityRules.warning?' → '+bridgeNames[c.next]:'';
  const t=carryingCity(b,me),target=t?undefined:cityTarget(b,me);
  const need=target?holdFor(target,me):0;
  const verb=t?'放下':need?(target?.stolen?'抢回':'夺塔'):target?.stolen?'接塔':'搬塔';
  const tip=need?' · '+(need-c.players[me.id].hold).toFixed(1)+' 秒':'';
  action.hidden=spectator||!!clock||me.dead||(!t&&!target&&!c.players[me.id].pressed);
  const text=bridgeNames[c.mode]+' '+left+' 秒'+warning+(action.hidden?'':'　'+key+' '+verb+tip);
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

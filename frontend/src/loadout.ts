import type { CollectionPage, Loadout } from '../../shared/collection';
import { skinFor } from '../../shared/skins';

let current: CollectionPage | undefined;
let received = 0;
const guest = new Map<number,number>();
export function setCollection(page?: CollectionPage) {
  current = page;
  received = performance.now();
}
export function collection() { return current; }
export function serverTime() { return current ? current.now + performance.now() - received : Date.now(); }
export function selectFreeTrait(power:number, trait:number) {
  if (Number.isInteger(trait) && trait>=0 && trait<3) guest.set(power,trait);
}
export function equipped(power:number): {skin:number;trait?:number;expires?:number} {
  const row:Loadout|undefined = current?.loadouts?.[power];
  if (row && skinFor(power,row.skin)) {
    if (row.expires && row.expires <= serverTime()) return {skin:0,trait:row.trait};
    return row;
  }
  return {skin:0,trait:current ? undefined : guest.get(power)};
}
export function owns(power:number,skin:number) {
  return skin===0 || !!current?.owned.some(r=>r.power===power && r.skin===skin)
    || !!current?.trials.some(r=>r.power===power && r.skin===skin && r.expires>serverTime());
}

import { ref, shallowRef } from 'vue';
import type { CollectionCommand } from '../../shared/collection';
export const selectedPower=ref(0), revision=ref(0), pending=ref(false), errorNotice=ref('');
export const book=shallowRef<CollectionPage>();
export const showDaily=ref(false);
export const openLook=shallowRef<(power:number,tier?:number,room?:boolean)=>void>();
export const openDaily=shallowRef<()=>void>();
let fetchCollection: (command?:CollectionCommand)=>Promise<CollectionPage>;
let account:()=>string|undefined;
let epoch=0;
export function bindCollection(name:typeof account,send:typeof fetchCollection){
  account=name;fetchCollection=send;
  window.addEventListener('card-access',()=>{
    ++epoch; pending.value=false; setCollection();book.value=undefined;showDaily.value=false;
    errorNotice.value='';revision.value++;
    if(account())void refreshCollection(undefined,true);
  });
  window.addEventListener('online',()=>void refreshCollection());
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && document.getElementById('game')?.hidden)void refreshCollection();
  });
}
export async function refreshCollection(command?:CollectionCommand,auto=false) {
  const name=account?.();
  if(!name || pending.value)return false;
  const token=++epoch;
  pending.value=true;errorNotice.value='';
  try {
    const page=await fetchCollection(command);
    if(token!==epoch || name!==account())return false;
    setCollection(page);book.value=page;
    if(auto&&!page.signed){
      const key='lx.sign.'+location.pathname+name+'.'+Math.floor((page.now+28800000)/86400000);
      try{showDaily.value=!localStorage.getItem(key);localStorage.setItem(key,'1')}catch{showDaily.value=true}
    }
    if(page.signed)showDaily.value=false;
    revision.value++;
    window.dispatchEvent(new Event('loadout-change'));
    return true;
  } catch(error) {
    if(token===epoch)errorNotice.value=error instanceof Error?error.message:'同步未完成，请重试';
    return false;
  } finally {if(token===epoch)pending.value=false}
}

import { computed, ref, shallowRef, watchEffect } from 'vue';
import type { LoadFestival } from './festival';
import { fragmentTrial, type CollectionCommand, type CollectionPage, type Loadout } from '../../shared/collection';
import { taskIndicators, nextRefresh } from './task-indicators';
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

export const selectedPower=ref(0), revision=ref(0), pending=ref(false), errorNotice=ref('');
export const book=shallowRef<CollectionPage>();
export function confirmFragmentTrial(power:number) {
  const {cost,days,skin} = fragmentTrial;
  const item = skinFor(power,skin);
  if (!item || !book.value || book.value.fragments < cost || owns(power,skin) || pending.value) return;
  if (confirm('使用 ' + cost + ' 个灵犀碎片体验「' + item.name + '」' + days + ' 天？确认后立即开始计时。'))
    return {request:crypto.randomUUID(), op:'fragments' as const, power};
}
// Wake only when a trial expires, including if the shop stays open.
export function useTrialExpiry(active: () => boolean) {
  watchEffect(cleanup => {
    if (!active() || !book.value?.trials.length) return;
    void revision.value;
    const now = serverTime();
    const next = Math.min(...book.value.trials.map(t => t.expires).filter(end => end > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => revision.value++, Math.min(next - now + 1, 2147483647));
    cleanup(() => window.clearTimeout(timer));
  });
}
const indicators = computed(() => taskIndicators(book.value));
export const tasksPending = computed(() => indicators.value.tasks);
export const challengesPending = computed(() => indicators.value.challenges);
export const roleRewards = computed(() => indicators.value.roles);
export type GrowthOrigin = 'home' | 'pick' | 'draft' | 'guide' | 'paused';
export const openLook = shallowRef<(power?: number, tier?: number, origin?: GrowthOrigin) => void>();
export let storeContext: () => { name: string; load: LoadFestival | null };
let fetchCollection: (command?:CollectionCommand)=>Promise<CollectionPage>;
let account:()=>string|undefined;
let epoch=0, refreshTimer=0;
export function bindCollection(name:typeof account,send:typeof fetchCollection, shop: typeof storeContext){
  storeContext=shop;
  account=name;fetchCollection=send;
  window.addEventListener('card-access',()=>{
    clearTimeout(refreshTimer);
    ++epoch; pending.value=false; setCollection();book.value=undefined;
    errorNotice.value='';revision.value++;
    if(account())void refreshCollection();
  });
  window.addEventListener('online',()=>void refreshCollection());
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && document.getElementById('game')?.hidden)void refreshCollection();
  });
}
export async function refreshCollection(command?:CollectionCommand) {
  const name=account?.();
  if(!name || pending.value)return false;
  const token=++epoch;
  pending.value=true;errorNotice.value='';
  try {
    const page=await fetchCollection(command);
    if(token!==epoch || name!==account())return false;
    setCollection(page);book.value=page;
    clearTimeout(refreshTimer);
    refreshTimer=window.setTimeout(() => {
      if (!document.hidden && account() === name) void refreshCollection();
    }, nextRefresh(page) - page.now + 100);
    revision.value++;
    window.dispatchEvent(new Event('loadout-change'));
    return true;
  } catch(error) {
    if(token===epoch)errorNotice.value=error instanceof Error?error.message:'同步未完成，请重试';
    return false;
  } finally {if(token===epoch)pending.value=false}
}

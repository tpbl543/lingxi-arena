import { computed, ref, shallowRef, watchEffect } from 'vue';
import type { LoadFestival } from './festival';
import { fragmentTrial, type CollectionCommand, type CollectionPage, type Loadout } from '../../shared/collection';
import { taskIndicators, nextRefresh } from './task-indicators';
import { skinFor } from '../../shared/skins';

const activeAccount = ref<string>();
export const signedIn = computed(() => !!activeAccount.value);
export const book = shallowRef<CollectionPage>();
let received = 0;
const guest = new Map<number,number>();
export function serverTime() { return book.value ? book.value.now + performance.now() - received : Date.now(); }
export function selectFreeTrait(power:number, trait:number) {
  if (Number.isInteger(trait) && trait>=0 && trait<3) guest.set(power,trait);
}
export function equipped(power:number): {skin:number;trait?:number;expires?:number} {
  // Practice and manual RTC both resolve the outgoing selection here.
  if (!signedIn.value) return {skin:0,trait:guest.get(power)};
  const row:Loadout|undefined = book.value?.loadouts[power];
  if (row && skinFor(power,row.skin)) {
    if (row.expires && row.expires <= serverTime()) return {skin:0,trait:row.trait};
    return row;
  }
  return {skin:0};
}
export function owns(power:number,skin:number) {
  if (skin===0) return true;
  return signedIn.value && (!!book.value?.owned.some(r=>r.power===power && r.skin===skin)
    || !!book.value?.trials.some(r=>r.power===power && r.skin===skin && r.expires>serverTime()));
}

export const selectedPower=ref(0), revision=ref(0), pending=ref(false), errorNotice=ref('');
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
let epoch=0, refreshTimer=0;
export function bindCollection(name:()=>string|undefined,send:typeof fetchCollection, shop: typeof storeContext){
  storeContext=shop;
  fetchCollection=send;
  window.addEventListener('card-access',()=>{
    clearTimeout(refreshTimer);
    ++epoch; pending.value=false; book.value=undefined;
    activeAccount.value=name();
    errorNotice.value='';revision.value++;
    if(signedIn.value)void refreshCollection();
  });
  window.addEventListener('online',()=>void refreshCollection());
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && document.getElementById('game')?.hidden)void refreshCollection();
  });
}
export async function refreshCollection(command?:CollectionCommand) {
  const name=activeAccount.value;
  if(!name || pending.value)return false;
  const token=++epoch;
  pending.value=true;errorNotice.value='';
  try {
    const page=await fetchCollection(command);
    if(token!==epoch || name!==activeAccount.value)return false;
    received=performance.now();
    book.value=page;
    clearTimeout(refreshTimer);
    refreshTimer=window.setTimeout(() => {
      if (!document.hidden && activeAccount.value === name) void refreshCollection();
    }, nextRefresh(page) - page.now + 100);
    revision.value++;
    window.dispatchEvent(new Event('loadout-change'));
    return true;
  } catch(error) {
    if(token===epoch)errorNotice.value=error instanceof Error?error.message:'同步未完成，请重试';
    return false;
  } finally {if(token===epoch)pending.value=false}
}

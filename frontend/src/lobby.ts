import { computed, reactive, watch } from 'vue';
import { arenas, supportsMap } from '../../shared/maps';
import type { Mode } from '../../shared/protocol';
import { modeNames, isMode } from '../../shared/modes';
import { directory } from './directory';
import { pref } from './preferences';

const mode = pref('format', '');
const firstSide = Number(pref('firstSide', 0));
const spy = Number(pref('spySize', 8));
export const preferences = reactive({
  mode: isMode(mode) ? mode : 'solo',
  firstSide: [0, 1, 2].includes(firstSide) ? firstSide : 0,
  team: pref('size', '3') === '5' ? 5 : 3,
  spy: [5, 6, 7, 8, 9, 10].includes(spy) ? spy : 8,
  get size(): number {
    if(this.mode==='gift')return 4;
    if (this.mode === 'duel') return 2;
    if (this.mode === 'freight') return 5;
    return this.mode === 'spy' ? this.spy : this.team;
  },
});
export const mapChoices = computed(() => arenas.map((_, id) => id).filter(id => supportsMap(preferences.mode, id)));
export const fixedMap = computed(() => mapChoices.value.length === 1);

export function modeTitle(mode: Mode, n: number) {
  if (import.meta.env.MODE === 'dispatch') return n + 'v' + n + ' 死亡退件';
  if (mode === 'duel') return '1v1 单挑';
  if (mode === 'freight') return '亡命快递 · 4/4/2';
  return mode === 'spy'
    ? n + ' 人卧底'
    : mode === 'solo'
      ? modeNames.solo
      : n + 'v' + n + ' ' + modeNames[mode];
}

export const navigation = reactive({
  step: 'home' as 'home' | 'servers' | 'manual' | 'modes' | 'ready',
  multi: true,
  intent: 'quick' as 'host' | 'quick',
  hosting: 'private' as 'private' | 'public' | 'direct',
  connected: false,
  casual: false,
  rtcOptIn: false,
  assisted: false,
  joinRTC: false,
  get atHome(): boolean {
    return this.step === 'home';
  },
  get tab(): string {
    if (this.intent === 'host' && this.multi) return 'multi';
    return !this.multi ? 'single' : this.casual ? 'casual' : 'competitive';
  },
  select(tab: 'competitive' | 'casual' | 'single' | 'multi') {
    this.multi = tab !== 'single';
    this.casual = tab === 'casual';
    this.intent = tab === 'multi' ? 'host' : 'quick';
    this.rtcOptIn = this.assisted = this.joinRTC = false;
    this.step = tab === 'multi' ? 'servers' : 'home';
  },
  host() {
    this.intent = 'host';
    this.rtcOptIn = false;
    this.assisted = false;
    this.hosting = directory.status === 'offline' ? 'direct' : 'private';
    this.step = 'modes';
  },
  back() {
    if (this.step === 'ready') {
      this.step = this.multi && this.intent === 'host' ? 'modes' : 'home';
    } else if (this.step === 'manual' || this.step === 'modes') this.select('multi');
    else if (this.step === 'servers') this.select('competitive');
  },
});
if (import.meta.env.MODE === 'dispatch') {
  preferences.mode = 'dispatch';
  navigation.select('single');
  navigation.step = 'ready';
}
watch(
  () => navigation.multi && !navigation.atHome && !navigation.connected,
  (open) => {
    directory.browsing = open;
  },
);
watch(
  () => directory.status,
  (status) => {
    if (status !== 'offline' || !directory.browsing) return;
    navigation.hosting = 'direct';
  },
);

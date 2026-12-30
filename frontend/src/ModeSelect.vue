<script setup lang="ts">
import { computed } from 'vue';
import { allModes, competitiveModes, casualModes, modeNames } from '../../shared/modes';
import { bombRules } from '../../shared/battle';
import { cityRules } from '../../shared/city/objectives';
import { rules as dispatch } from '../../shared/dispatch/map';
import { rules as freight } from '../../shared/freight';
import { giftDuration } from '../../shared/gifts';
import { undercover } from '../../shared/undercover';
import { phase } from '../../shared/festival';
import type { Mode } from '../../shared/protocol';
import { matchActivity, queueHint } from './match-activity';
import { directory } from './directory';
import { navigation as nav, preferences } from './lobby';
import ModeArt from './ModeArt.vue';
import './mode-select.css';

const tabs = [
  { id: 'competitive', label: '竞技', icon: 'swords' },
  { id: 'casual', label: '休闲', icon: 'pad' },
  { id: 'single', label: '练习', icon: 'target' },
  { id: 'multi', label: '服务器房间', icon: 'people' },
] as const;
function spyTarget(kind: 'real' | 'fake') {
  const goals = Object.values(undercover.rooms).map(room => room[kind]);
  return Math.min(...goals) + '–' + Math.max(...goals);
}
const hints: Record<Mode, string[]> = {
  dispatch: ['15 局抢 8 · 双层转运', `投递真件，守住 ${dispatch.fuse} 秒`],
  city: [`先得 ${cityRules.goal} 分获胜`, `${cityRules.duration / 60} 分钟后高分胜`],
  freight: [`送达或销赃 ${freight.goal} 件`, `超市采样 ${freight.samples} 份撤离`],
  tower: ['沿一路拆塔', '摧毁敌方水晶获胜'],
  bomb: [`先赢 ${bombRules.wins} 局`, `${bombRules.wins - 1} 平后净胜 2 局`],
  duel: ['一人一命', '击败对手获胜'],
  solo: ['8 人混战', '活到最后获胜'],
  gift: [`${giftDuration / 60} 分钟高分胜`, '同分加时'],
  spy: [`真件 ${spyTarget('real')} 分胜`, `假件 ${spyTarget('fake')} 分胜`],
};
const hosting = computed(() => nav.step === 'modes');
const matching = computed(() => nav.multi && !hosting.value);
const layout = computed(() => !matching.value ? 'practice' : nav.tab);
const modes = computed(() => !matching.value ? allModes : nav.casual ? casualModes : competitiveModes);
const activity = computed(() => matchActivity(directory.online ? directory.rooms : [], nav.casual));
function choose(id: Mode) {
  preferences.mode = id;
  nav.step = 'ready';
}
</script>
<template>
  <div class="modeMenu" :class="[layout,{hosting}]">
    <aside>
      <h2>{{ hosting ? '创建房间' : '选择模式' }}</h2>
      <div v-if="!hosting" class="queueTypes" role="group" aria-label="游戏类型">
        <button v-for="tab in tabs" :id="tab.id" :key="tab.id" :data-action="tab.id"
          :aria-pressed="nav.tab === tab.id" @click="nav.select(tab.id)">
          <svg v-if="tab.icon === 'target'" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/></svg>
          <svg v-else-if="tab.icon === 'pad'" viewBox="0 0 24 24"><path d="M7 5h10q3 0 4 5l1 6q0 5-4 2l-3-3H9l-3 3q-4 3-4-2l1-6q1-5 4-5Z"/><path d="M6 10h4m-2-2v4m7-1h.1m2-2h.1"/></svg>
          <svg v-else><use :href="'#'+tab.icon" /></svg>
          {{ tab.label }}
          <svg class="tabArrow"><use href="#arrow"/></svg>
        </button>
      </div>
      <template v-if="!hosting">
        <small>{{ nav.tab === 'single' ? '单人练习 · 不计战绩' : nav.casual ? '休闲匹配 · 不计排位' : '竞技匹配 · 分模式排位' }}</small>
        <button class="enterShop" data-action="festival" aria-haspopup="dialog">
          <svg viewBox="0 0 24 24"><path d="M4 8h16l1.5 13h-19zM8 10V7a4 4 0 0 1 8 0v3"/><path d="m12 12 1 2 2 .7-2 1-1 2-1-2-2-1 2-.7z" fill="currentColor" stroke="none"/></svg>商店
        </button>
      </template>
    </aside>
    <div id="formats" role="group" aria-label="对战模式">
      <button v-for="(id,i) in modes" :key="id" :data-format="id"
        :class="{ major: i < 3, seeking: matching && activity.get(id)?.waiting }"
        :title="matching ? queueHint(activity.get(id)) : undefined" @click="choose(id)">
        <ModeArt :mode="id" />
        <span class="formatName">{{ id === 'gift' && phase(Date.now()) ? '礼物争夺战' : modeNames[id] }}
          <small><span v-for="rule in hints[id]" :key="rule">{{ rule }}</span></small>
        </span>
        <span v-if="matching && directory.online" class="matchCount">
          <span v-if="activity.get(id)?.waiting" class="seekingCount">等人 <b>{{ activity.get(id)?.waiting }}</b></span>
          <span v-if="activity.get(id)?.playing" class="playingCount">在玩 <b>{{ activity.get(id)?.playing }}</b></span>
          <span v-if="!activity.has(id)" class="idleCount">暂无玩家</span>
        </span>
        <svg class="modeArrow"><use href="#arrow"/></svg>
      </button>
    </div>
  </div>
</template>

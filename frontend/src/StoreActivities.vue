<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { dailyGold, signMilestones, streakBonus } from '../../shared/collection';
import { challenges, effects, missions, pass, phase, titles, type FestivalPage } from '../../shared/festival';
import { book, pending, errorNotice, refreshCollection, challengesPending } from './loadout';
import { artUrl, players } from './portraits';
import { celebration, memory } from './festival';
import StoreMoney from './StoreMoney.vue';
import ChallengeList from './ChallengeList.vue';

const props = defineProps<{
  name: string; power: number; page: FestivalPage; loggedIn: boolean; busy: boolean; failed: boolean;
}>();
const emit = defineEmits<{ retry: []; catalog: [] }>();
const views = { daily: '每日签到', limited: '限时挑战', event: '双旦庆典', year: '年度回忆' };
const view = ref<keyof typeof views>('daily');
const dots = computed(() => ({
  daily: !!book.value && !book.value.signed,
  limited: challengesPending.value,
  event: !!book.value?.festivalPending,
  year: false,
}));
const tools = ref<HTMLElement>(), postcard = ref<HTMLCanvasElement>();
const result = ref('');
const streak = computed(() => book.value?.streak ?? 0);
const claimed = computed(() => book.value?.signed ? (streak.value - 1) % 7 + 1 : streak.value % 7);
async function sign(op: 'sign' | 'makeup') {
  result.value = '';
  if (await refreshCollection({op})) result.value = op === 'sign' ? '今日奖励已到账' : '已补签昨天';
}
watch(view, key => {
  if (key === 'event' || key === 'year') emit('catalog');
}, {flush: 'post'});
watch([postcard, () => props.page], ([canvas, page], _, cleanup) => {
  if (!canvas) return;
  const draw = () => memory(canvas, props.name, page);
  draw();
  const card = players.find(v => v.p === page.year.power);
  if (card && !card.image.complete) {
    card.image.addEventListener('load', draw, {once:true});
    cleanup(() => card.image.removeEventListener('load', draw));
  }
});
function save() {
  const a = document.createElement('a');
  a.href = postcard.value!.toDataURL();
  a.download = '灵犀宇宙-2026.png';
  a.click();
}
function replay() {
  celebration(tools.value!, props.name, props.power, props.page, () => {});
}
</script>

<template>
  <section class="taskHub">
    <div class="taskTabs" role="group" aria-label="活动与任务">
      <button v-for="(label,key) in views" :key="key" :aria-pressed="view === key" :class="{pending: dots[key]}" :data-view="key" @click="view = key">{{ label }}</button>
    </div>
    <div ref="tools" :key="view" class="taskContent">
      <template v-if="view === 'daily'">
        <div class="checkIn">
          <h3>连续签到 <strong>{{ streak }}</strong> 天</h3>
          <span v-if="book">对局金币 +{{ book.signed ? streakBonus(streak) : 0 }}%　今日 {{ book.dailyCoins }} / 100</span>
          <div class="rewardWeek">
            <div v-for="(n,i) in dailyGold" :key="i" :class="{ taken: i < claimed, today: !book?.signed && i === streak%7 }">
              <small>第 {{ i+1 }} 天</small>
              <StoreMoney :coins="n" :diamonds="i === 6 ? 1 : 0"/>
            </div>
          </div>
          <div class="claimBar">
            <button v-if="!loggedIn" class="take" data-action="accounts">登录后签到</button>
            <template v-else-if="book">
              <button class="take" data-task="sign" :disabled="book.signed || busy" @click="sign('sign')">
                {{ book.signed ? '今日已签到' : '签到领取' }}
              </button>
              <button v-if="book.canMakeup" data-task="makeup" :disabled="busy" @click="sign('makeup')">补签昨天 · 每月一次</button>
            </template>
            <button v-else-if="!pending" @click="$emit('retry')">重新同步</button>
            <output role="status">{{ pending ? '同步中…' : errorNotice || result }}</output>
          </div>
          <p>北京时间零点刷新。每七天开启新一轮，连续天数保留。</p>
        </div>
        <h3>连续签到奖励</h3>
        <div class="milestones">
          <div v-for="[day,reward] in signMilestones" :key="day">
            <b>{{ day }} 天</b>{{ reward }}<strong v-if="book?.milestones.includes(day)">已领取</strong>
          </div>
        </div>
        <div v-if="book?.milestones.includes(100)" class="souvenir"><img :src="artUrl(0,4)" alt="百日同行纪念头像">百日同行 <b v-if="book.milestones.includes(730)">两年同行</b></div>
      </template>
      <template v-else-if="view === 'limited'">
        <button v-if="!loggedIn" data-action="accounts">登录查看挑战</button>
        <template v-else-if="book?.events.length">
          <p>只累计活动期间开始并完成的有效对局。达标后预留奖励，每人限领一次。</p>
          <ChallengeList :events="book.events"/>
        </template>
        <button v-else-if="!book && !pending" @click="$emit('retry')">加载失败，点击重试</button>
        <p v-else>{{ pending ? '正在同步…' : '当前没有可参加的挑战' }}</p>
      </template>
      <button v-else-if="failed" @click="$emit('retry')">活动数据同步失败，点此重试</button>
      <template v-else-if="view === 'event'">
        <h3>星雪结晶　{{ page.points }} / 500</h3>
        <p>2026.12.25 – 2027.01.03　{{ phase(page.now) ? '活动进行中' : '活动期间可收集，解锁后永久保留' }}</p>
        <div class="milestones">
          <div v-if="page.stats.grantedCrystals">奖励发放<b>累计到账</b><strong>+{{ page.stats.grantedCrystals }}</strong></div>
          <div v-for="[s,v,t,p] in missions(page.stats)" :key="s">{{ s }}<b>{{ t ? Math.min(v,t) + ' / ' + t : v + ' 次' }}</b><strong>+{{ p }}</strong></div>
        </div>
        <p v-for="[threshold,,id] in pass.filter(row => row[1] === 'effect')" :key="threshold">
          {{ effects[id] }}　{{ page.points >= threshold ? '已生效' : threshold + ' 结晶自动解锁' }}
        </p>
        <h3>称号任务</h3>
        <div class="milestones">
          <div v-for="([s,v,t],i) in challenges(page.stats)" :key="s">
            {{ s }}<b>{{ Math.min(v,t) }} / {{ t }}</b><strong>{{ v >= t ? '已解锁' : titles[i+1] }}</strong>
          </div>
        </div>
      </template>
      <template v-else>
        <canvas ref="postcard" class="postcard" width="960" height="540"></canvas>
        <div class="claimBar">
          <button v-if="loggedIn" class="take" data-save :disabled="busy" @click="save">保存年度回忆 PNG</button>
          <button v-else class="take" data-action="accounts">登录查看个人回忆</button>
          <button data-show @click="replay">重播跨年动画</button>
        </div>
      </template>
    </div>
  </section>
</template>

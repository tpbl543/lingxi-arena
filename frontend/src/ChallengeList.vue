<script setup lang="ts">
import { ref } from 'vue';
import { conditions, describePrize, type EventProgress } from '../../shared/rewards';
import { pending, refreshCollection, errorNotice, serverTime } from './loadout';
import { canClaim } from './task-indicators';
defineProps<{ events: EventProgress[]; compact?: boolean }>();
const state = ref('');
const stamp = (n: number) => new Date(n).toLocaleString('zh-CN',
  { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false });
async function claim(event: EventProgress) {
  state.value = '';
  if (await refreshCollection({ op:'claim', event:event.id })) state.value = '奖励已到账，详情见个人通知。';
}
function progress(e: EventProgress) {
  return [e.games && '对局 ' + e.played + '/' + e.games, e.wins && '胜利 ' + e.won + '/' + e.wins,
    e.gifts && '送回 ' + e.delivered + '/' + e.gifts].filter(Boolean).join('　');
}
</script>

<template>
  <section class="challenges" :class="{compact}">
    <output role="status" v-if="state || errorNotice">{{ errorNotice || state }}</output>
    <article v-for="event in events" :key="event.id" :data-challenge="event.id">
      <div>
        <h3>{{ event.title }}</h3>
        <p v-if="!compact">{{ conditions(event) }}</p>
        <b>{{ describePrize(event.prize) }}</b>
        <p v-if="!compact">{{ progress(event) }}　·　{{ stamp(event.ends) }} 截止</p>
        <small v-if="!event.claimed">{{ stamp(event.deadline) }} 前领取{{ event.prize.skin && !event.prize.days ? ' · 同款转为纪念徽章' : '' }}</small>
      </div>
      <button v-if="canClaim(event,serverTime())" type="button" :disabled="pending" @click="claim(event)">领取奖励</button>
      <strong v-else>{{ event.claimed ? '已领取' : !event.remaining ? '已领完' : event.paused ? '已暂停' : '剩余 ' + event.remaining + ' 份' }}</strong>
    </article>
  </section>
</template>

<style scoped>
.challenges {container-type:inline-size}
.challenges article {display:grid;grid-template-columns:minmax(0,1fr) max-content;align-items:center;gap:1em;padding:1.2em .3em;border-bottom:1px solid #bec5ff42}
.challenges article>div {min-width:0;overflow-wrap:anywhere}
.challenges h3 {display:block;font-size:1.16em;margin:0 0 .4em}
.challenges h3::before {content:none}
.challenges p,.challenges small {color:#cad1eb;margin:.35em 0}
.challenges b,.challenges output {display:block;color:#ffe49a}
.challenges button {width:auto;white-space:nowrap;background:var(--lime,#daff41);color:#14182a;padding:.65em 1.05em;font-weight:800;border:0;border-radius:0}
.challenges button:not(:disabled):hover {background:#f3ffb4;color:#14182a}
.challenges.compact article {font-size:.92em;padding:.6em;border-left:3px solid var(--lime);background:#ffffff0e}
.challenges.compact {margin-bottom:1em}
@container (max-width:340px) {
  .challenges article {grid-template-columns:minmax(0,1fr);gap:.6em}
  .challenges button {min-height:36px}
}
</style>

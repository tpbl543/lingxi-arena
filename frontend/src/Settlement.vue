<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { accountXP } from '../../shared/career';
import { modeNames } from '../../shared/modes';
import { book } from './loadout';
import StoreMoney from './StoreMoney.vue';
import { flyCredits } from './render/credit-flight';
import { credits, progressOf, walletAt, type Settlement } from './settlement';
import { renderRank } from './render/rank-result';
import './render/rank-result.css';
import './settlement.css';

const props = defineProps<{ load?: () => Promise<Settlement | undefined>; note?: string }>();
const data = shallowRef<Settlement>();
const account = computed(() => data.value && progressOf(data.value));
const shown = ref(0);
const wallet = computed(() => data.value ? walletAt(data.value, shown.value) : book.value);
const panel = ref<HTMLElement>();
const purse = ref<HTMLElement>();
const heading = ref<HTMLElement>();
const pending = ref(!!props.load);
let observer: IntersectionObserver | undefined;
let frame = 0;

onMounted(async () => {
  if (!props.load) return;
  const result = await props.load();
  if (!panel.value) return;
  pending.value = false;
  if (!result) return;
  data.value = result;
  await nextTick();
  if (!panel.value) return;
  const rank = account.value?.rank;
  if (rank && heading.value) renderRank(heading.value, rank);
  const gains = credits(result);
  if (!purse.value || !Object.values(gains).some(Boolean) || matchMedia('(prefers-reduced-motion:reduce)').matches ||
      !('IntersectionObserver' in window)) {
    shown.value = 1;
    return;
  }
  // The receipt can beat the victory animation. Start counting only on reveal.
  observer = new IntersectionObserver(entries => {
    if (!purse.value || !entries.some(entry => entry.isIntersecting)) return;
    observer?.disconnect();
    flyCredits(purse.value, gains);
    const start = performance.now() + 580;
    function count(now: number) {
      shown.value = Math.min(1, Math.max(0, now - start) / 470);
      if (shown.value < 1) frame = requestAnimationFrame(count);
    }
    frame = requestAnimationFrame(count);
  });
  observer.observe(purse.value);
});
onUnmounted(() => {
  observer?.disconnect();
  cancelAnimationFrame(frame);
});
</script>

<template>
  <div ref="panel" class="settlement">
    <Teleport to="#menuTitle">
      <span v-if="wallet" ref="purse" class="resultWallet" aria-label="账户余额">
        <StoreMoney class="resultMoney" wallet :coins="wallet.coins" :diamonds="wallet.diamonds"
          :fragments="wallet.fragments" :crystals="wallet.crystals" />
        <span class="creditFlight" aria-hidden="true"></span>
      </span>
    </Teleport>
    <div v-if="account && data" class="resultGrowth">
      <div class="resultXp rankProgress" :data-promotion="account.xp.leveled">
        <strong>账号经验 <b>Lv.{{ account.xp.level }}</b>
          <span v-if="account.xp.gain">+{{ account.xp.gain }}</span>
        </strong>
        <div class="rankProgressLabels">
          <b>{{ account.xp.progress }} / {{ accountXP.step }}</b>
          <span>升级还差 {{ accountXP.step - account.xp.progress }} 经验</span>
        </div>
        <div class="rankProgressTrack" role="progressbar" aria-label="账号经验" :aria-valuenow="account.xp.progress"
          :aria-valuemax="accountXP.step"><i :style="account.xp.bars"></i></div>
      </div>
      <div class="resultRank" :class="{promoted: account.rank?.promotion}">
        <strong v-if="account.rank" ref="heading"></strong>
        <template v-else><strong>{{ modeNames[data.receipt.mode] }}</strong><span>本局不计排位</span></template>
      </div>
    </div>
    <div v-if="note || (load && !data) || (data && !data.balance)" class="resultHint" role="status">
      {{ note || (pending ? '正在同步本局结算…' : data ? '余额同步中，请稍后在商店查看。' : '结算仍在同步，请稍后查看个人战绩。') }}
    </div>
    <details v-if="account?.details.length" class="resultBreakdown">
      <summary>奖励明细</summary>
      <div v-for="entry in account.details" :key="entry">{{ entry }}</div>
    </details>
  </div>
</template>
